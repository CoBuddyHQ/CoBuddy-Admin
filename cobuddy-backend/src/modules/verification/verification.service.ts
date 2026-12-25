import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.module';
import {
  VerificationStatus,
  VerificationApplicantType,
  UserVerificationStatus,
  Prisma,
} from '@prisma/client';
import { ListCasesDto } from './dto/list-cases.dto';
import { DecisionDto } from './dto/decision.dto';
import { ProfileChangeDecisionDto } from './dto/profile-change-decision.dto';
import { UpdateThresholdsDto } from './dto/update-thresholds.dto';
import { AuthStaffPayload } from '@/common/decorators/current-user.decorator';
import { scopedCities } from '@/common/auth/city-scope';

@Injectable()
export class VerificationService {
  private readonly logger = new Logger(VerificationService.name);

  constructor(private prisma: PrismaService) {}

  private async applicantScope(user: AuthStaffPayload): Promise<Prisma.VerificationCaseWhereInput> {
    const cities = scopedCities(user);
    if (cities === undefined) return {};
    const [customers, companions] = await Promise.all([
      this.prisma.customer.findMany({ where: { cityId: { in: cities } }, select: { id: true } }),
      this.prisma.companion.findMany({ where: { cityId: { in: cities } }, select: { id: true } }),
    ]);
    return {
      OR: [
        { applicantType: 'CUSTOMER', applicantId: { in: customers.map(({ id }) => id) } },
        { applicantType: 'COMPANION', applicantId: { in: companions.map(({ id }) => id) } },
      ],
    };
  }

  private async assertApplicantScope(
    kyc: { applicantType: VerificationApplicantType; applicantId: string },
    user: AuthStaffPayload,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const cities = scopedCities(user);
    if (cities === undefined) return;
    const query = { where: { id: kyc.applicantId, cityId: { in: cities } }, select: { id: true } };
    const applicant =
      kyc.applicantType === 'CUSTOMER'
        ? await db.customer.findFirst(query)
        : await db.companion.findFirst(query);
    if (!applicant) throw new NotFoundException('Verification case not found');
  }

  async listCases(dto: ListCasesDto, user: AuthStaffPayload) {
    const { page, pageSize, status, applicantType } = dto;
    const skip = (page - 1) * pageSize;

    const where: Prisma.VerificationCaseWhereInput = await this.applicantScope(user);
    if (status) where.status = status;
    if (applicantType) where.applicantType = applicantType;

    const [items, total] = await Promise.all([
      this.prisma.verificationCase.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
        include: { auditTrail: { orderBy: { timestamp: 'asc' } } },
      }),
      this.prisma.verificationCase.count({ where }),
    ]);

    // Enrich cases with applicantName
    const companionIds = items
      .filter((i) => i.applicantType === 'COMPANION')
      .map((i) => i.applicantId);
    const customerIds = items
      .filter((i) => i.applicantType === 'CUSTOMER')
      .map((i) => i.applicantId);
    const [companions, customers] = await Promise.all([
      this.prisma.companion.findMany({
        where: { id: { in: companionIds } },
        select: { id: true, name: true },
      }),
      this.prisma.customer.findMany({
        where: { id: { in: customerIds } },
        select: { id: true, name: true },
      }),
    ]);
    const nameMap = new Map<string, string>();
    companions.forEach((c) => nameMap.set(c.id, c.name));
    customers.forEach((c) => nameMap.set(c.id, c.name));

    const enrichedItems = items.map((item) => ({
      ...item,
      applicantName:
        nameMap.get(item.applicantId) ||
        (item.applicantType === 'COMPANION' ? 'Companion Partner' : 'Customer'),
    }));

    return {
      data: enrichedItems,
      meta: {
        page,
        pageSize,
        totalItems: total,
        totalPages: Math.ceil(total / pageSize),
        hasNext: page < Math.ceil(total / pageSize),
        hasPrevious: page > 1,
      },
    };
  }

  async getCase(id: string, user: AuthStaffPayload) {
    const kyc = await this.prisma.verificationCase.findUnique({
      where: { id },
      include: { auditTrail: { orderBy: { timestamp: 'asc' } } },
    });
    if (!kyc) throw new NotFoundException('Verification case not found');
    await this.assertApplicantScope(kyc, user);
    return { data: kyc };
  }

  async decideCase(id: string, dto: DecisionDto, user: AuthStaffPayload) {
    const validDecisions = [
      VerificationStatus.APPROVED,
      VerificationStatus.REJECTED,
      VerificationStatus.REQUEST_RESUBMISSION,
    ];
    if (!validDecisions.includes(dto.decision)) {
      throw new BadRequestException('Invalid decision');
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const kyc = await tx.verificationCase.findUnique({ where: { id } });
      if (!kyc) throw new NotFoundException('Verification case not found');
      await this.assertApplicantScope(kyc, user, tx);
      if (kyc.status !== VerificationStatus.PENDING_MANUAL_REVIEW)
        throw new ConflictException('This case is no longer pending manual review');

      // Claim the pending case before changing applicant status or recording the decision.
      const claim = await tx.verificationCase.updateMany({
        where: {
          id,
          status: VerificationStatus.PENDING_MANUAL_REVIEW,
          submittedAt: kyc.submittedAt,
        },
        data: {
          status: dto.decision,
          reviewNotes: dto.reason || kyc.reviewNotes,
          reviewedByStaffId: user.sub,
          decidedAt: new Date(),
        },
      });
      if (claim.count !== 1)
        throw new ConflictException(
          'This case was decided by another reviewer. Refresh the queue.',
        );

      await tx.verificationAuditEvent.create({
        data: {
          caseId: id,
          action: `DECISION_${dto.decision}`,
          actor: user.name,
          actorId: user.sub,
          notes: dto.notes || dto.reason || null,
        },
      });

      if (
        dto.decision === VerificationStatus.APPROVED ||
        dto.decision === VerificationStatus.REJECTED
      ) {
        const updateData = {
          verificationStatus:
            dto.decision === VerificationStatus.APPROVED
              ? UserVerificationStatus.VERIFIED
              : UserVerificationStatus.REJECTED,
        };
        if (kyc.applicantType === VerificationApplicantType.CUSTOMER) {
          await tx.customer.update({ where: { id: kyc.applicantId }, data: updateData });
        } else if (kyc.applicantType === VerificationApplicantType.COMPANION) {
          await tx.companion.update({ where: { id: kyc.applicantId }, data: updateData });
        }
      }

      return tx.verificationCase.findUniqueOrThrow({ where: { id } });
    });

    // Both mobile contracts currently support only approved and rejected.
    if (dto.decision === VerificationStatus.REQUEST_RESUBMISSION) {
      return {
        data: result,
        downstreamSynced: false,
        meta: { downstreamSynced: false },
        message: 'Resubmission recorded in Admin. Contact the applicant through support.',
      };
    }

    // Notify Companion Backend via S2S
    let downstreamSynced = false;
    if (result.applicantType === VerificationApplicantType.COMPANION) {
      const companionApiUrl = (
        process.env.COMPANION_API_URL || 'http://companion-backend:4001'
      ).replace(/\/+$/, '');
      const internalSecret = process.env.INTERNAL_SERVICE_SECRET || '';
      if (internalSecret) {
        try {
          const res = await fetch(
            `${companionApiUrl}/api/v1/internal/companions/${encodeURIComponent(result.applicantId)}/verification-decision`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Internal-Service-Key': internalSecret,
              },
              body: JSON.stringify({
                status: dto.decision === VerificationStatus.APPROVED ? 'approved' : 'rejected',
                reason: dto.reason || dto.notes,
              }),
              signal: AbortSignal.timeout(12000),
            },
          );
          downstreamSynced = res.ok;
          if (!res.ok) {
            this.logger.warn(
              `Companion verification decision sync failed for ${result.applicantId}: HTTP ${res.status}`,
            );
          }
        } catch (err: any) {
          this.logger.warn(
            `Companion verification decision sync error for ${result.applicantId}: ${err?.message || 'unknown error'}`,
          );
        }
      }
    }

    // Notify Customer Backend via S2S
    if (result.applicantType === VerificationApplicantType.CUSTOMER) {
      const customerApiUrl = (
        process.env.CUSTOMER_API_URL || 'http://customer-backend:4002'
      ).replace(/\/+$/, '');
      const internalSecret = process.env.INTERNAL_SERVICE_SECRET || '';
      if (internalSecret) {
        try {
          const res = await fetch(
            `${customerApiUrl}/api/v1/internal/bookings/customers/${encodeURIComponent(result.applicantId)}/verification-decision`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Internal-Service-Key': internalSecret,
              },
              body: JSON.stringify({
                status: dto.decision === VerificationStatus.APPROVED ? 'approved' : 'rejected',
                reason: dto.reason || dto.notes,
              }),
              signal: AbortSignal.timeout(12000),
            },
          );
          downstreamSynced = res.ok;
          if (!res.ok) {
            this.logger.warn(
              `Customer verification decision sync failed for ${result.applicantId}: HTTP ${res.status}`,
            );
          }
        } catch (err: any) {
          this.logger.warn(
            `Customer verification decision sync error for ${result.applicantId}: ${err?.message || 'unknown error'}`,
          );
        }
      }
    }

    return {
      data: result,
      downstreamSynced,
      meta: { downstreamSynced },
      message: downstreamSynced
        ? `Case ${dto.decision.toLowerCase()}`
        : `Case ${dto.decision.toLowerCase()} in Admin, but downstream sync did not complete.`,
    };
  }

  async rerunAutoCheck(caseId: string, user: AuthStaffPayload) {
    const kyc = await this.prisma.verificationCase.findUnique({ where: { id: caseId } });
    if (!kyc) throw new NotFoundException('Verification case not found');
    await this.assertApplicantScope(kyc, user);

    // No verification provider is integrated. Stored or fabricated results are not a fresh check.
    throw new ServiceUnavailableException('Verification provider is not configured');
  }

  private async getThresholdsRaw() {
    return this.prisma.verificationThreshold.findUnique({ where: { id: 'singleton' } });
  }

  async getThresholds() {
    let t = await this.getThresholdsRaw();
    if (!t) {
      t = await this.prisma.verificationThreshold.upsert({
        where: { id: 'singleton' },
        create: { id: 'singleton' },
        update: { id: 'singleton' },
      });
    }
    return { data: t };
  }

  async updateThresholds(dto: UpdateThresholdsDto) {
    try {
      const data = await this.prisma.$transaction(
        async (tx) => {
          const existing = await tx.verificationThreshold.findUnique({
            where: { id: 'singleton' },
          });
          const approve = dto.autoApproveThreshold ?? existing?.autoApproveThreshold ?? 90;
          const reject = dto.autoRejectThreshold ?? existing?.autoRejectThreshold ?? 30;
          if (reject >= approve)
            throw new BadRequestException(
              'Auto-reject threshold must be lower than auto-approve threshold',
            );
          return tx.verificationThreshold.upsert({
            where: { id: 'singleton' },
            update: dto,
            create: { id: 'singleton', ...dto },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      return { data, message: 'Thresholds updated' };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2034', 'P2002'].includes(error.code)
      )
        throw new ConflictException('Verification settings changed. Reload before saving again.');
      throw error;
    }
  }

  async listProfileChanges(
    params: { status?: string; applicantType?: string; page?: number; pageSize?: number },
    user: AuthStaffPayload,
  ) {
    const page = Math.max(1, Number.isFinite(params.page) ? Math.floor(params.page!) : 1);
    const pageSize = Math.min(
      50,
      Math.max(1, Number.isFinite(params.pageSize) ? Math.floor(params.pageSize!) : 20),
    );
    const skip = (page - 1) * pageSize;

    const where: Prisma.ProfileChangeRequestWhereInput = {};
    const cities = scopedCities(user);
    if (cities !== undefined) {
      where.cityId = { in: cities };
    }
    if (params.status && ['PENDING_REVIEW', 'APPROVED', 'REJECTED'].includes(params.status)) {
      where.status = params.status;
    }
    if (params.applicantType && ['CUSTOMER', 'COMPANION'].includes(params.applicantType)) {
      where.applicantType = params.applicantType;
    }

    const [items, total] = await Promise.all([
      this.prisma.profileChangeRequest.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.profileChangeRequest.count({ where }),
    ]);

    return {
      data: items,
      meta: {
        page,
        pageSize,
        totalItems: total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
        hasNext: skip + items.length < total,
        hasPrevious: page > 1,
      },
    };
  }

  async decideProfileChange(id: string, dto: ProfileChangeDecisionDto, user: AuthStaffPayload) {
    if (dto.decision === 'REJECTED' && !String(dto.reason || '').trim()) {
      throw new BadRequestException('A rejection reason is required.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.profileChangeRequest.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Profile change request not found');
      const cities = scopedCities(user);
      if (cities !== undefined && (!existing.cityId || !cities.includes(existing.cityId))) {
        throw new NotFoundException('Profile change request not found');
      }
      if (existing.status !== 'PENDING_REVIEW') {
        throw new ConflictException('This profile change request has already been decided.');
      }

      const now = new Date();
      const prevAudit = Array.isArray(existing.auditLog) ? (existing.auditLog as any[]) : [];
      const claim = await tx.profileChangeRequest.updateMany({
        where: { id, status: 'PENDING_REVIEW' },
        data: {
          status: dto.decision,
          reviewNotes: dto.reason?.trim() || null,
          reviewedByStaffId: user.sub,
          reviewedByName: user.name,
          faceMatchStatus: dto.faceMatchStatus ?? existing.faceMatchStatus,
          decidedAt: now,
          auditLog: [
            ...prevAudit,
            {
              action: `DECISION_${dto.decision}`,
              actor: user.name,
              actorId: user.sub,
              timestamp: now.toISOString(),
              notes: dto.reason?.trim() || null,
            },
          ],
        },
      });
      if (claim.count !== 1) {
        throw new ConflictException(
          'This profile change request was decided by another reviewer. Refresh the queue.',
        );
      }

      if (dto.decision === 'APPROVED') {
        const reqFields = (existing.requestedFields as Record<string, any>) || {};
        if (existing.applicantType === 'CUSTOMER' && typeof reqFields.name === 'string') {
          await tx.customer.updateMany({
            where: { id: existing.applicantId },
            data: { name: reqFields.name },
          });
        } else if (existing.applicantType === 'COMPANION') {
          const compData: Record<string, any> = {};
          if (typeof reqFields.displayName === 'string') compData.name = reqFields.displayName;
          else if (typeof reqFields.legalName === 'string') compData.name = reqFields.legalName;
          if (Object.keys(compData).length > 0) {
            await tx.companion.updateMany({
              where: { id: existing.applicantId },
              data: compData,
            });
          }
        }
      }

      return tx.profileChangeRequest.findUniqueOrThrow({ where: { id } });
    });

    let downstreamSynced = false;
    const internalSecret = (process.env.INTERNAL_SERVICE_SECRET || '').trim();
    const targetBaseUrl =
      updated.applicantType === 'COMPANION'
        ? (process.env.COMPANION_API_URL || '').trim()
        : (process.env.CUSTOMER_API_URL || '').trim();
    if (internalSecret && targetBaseUrl) {
      try {
        const res = await fetch(
          `${targetBaseUrl.replace(/\/+$/, '')}/api/v1/internal/profile-change-requests/${encodeURIComponent(updated.id)}/decision`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalSecret,
            },
            body: JSON.stringify({
              status: dto.decision,
              reviewNotes: dto.reason?.trim() || undefined,
              reviewedByStaffId: user.sub,
              reviewedByName: user.name,
              faceMatchStatus: dto.faceMatchStatus || undefined,
            }),
            signal: AbortSignal.timeout(12_000),
          },
        );
        downstreamSynced = res.ok;
      } catch (err: any) {
        this.logger.warn(
          `Profile change callback failed for ${updated.id}: ${err?.message || 'unknown error'}`,
        );
      }
    }

    return {
      data: updated,
      downstreamSynced,
      meta: { downstreamSynced },
      message: downstreamSynced
        ? `Profile change ${dto.decision.toLowerCase()}.`
        : `Profile change ${dto.decision.toLowerCase()} in Admin, but downstream sync did not complete.`,
    };
  }
}
