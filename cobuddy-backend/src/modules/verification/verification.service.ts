import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
  UnauthorizedException,
  ServiceUnavailableException,
  Optional,
} from '@nestjs/common';
import * as crypto from 'crypto';
import type { Response } from 'express';
import { PrismaService } from '@/prisma/prisma.module';
import { AdminOutboxService } from '@/modules/internal-sync/admin-outbox.service';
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

  constructor(
    private prisma: PrismaService,
    @Optional() private outbox?: AdminOutboxService,
  ) {}

  private getMediaSigningSecret(): string | null {
    const raw = (process.env.JWT_ACCESS_SECRET || process.env.INTERNAL_SERVICE_SECRET || '').trim();
    return raw.length >= 16 ? raw : null;
  }

  private signMediaToken(payload: {
    adminId: string;
    adminName: string;
    applicantType: 'CUSTOMER' | 'COMPANION';
    applicantId: string;
    slot: string;
    fileId?: string;
    exp: number;
  }): string | null {
    const secret = this.getMediaSigningSecret();
    if (!secret) return null;
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    return `${body}.${sig}`;
  }

  private verifyMediaToken(token: string): {
    adminId: string;
    adminName: string;
    applicantType: 'CUSTOMER' | 'COMPANION';
    applicantId: string;
    slot: string;
    fileId?: string;
    exp: number;
  } {
    const secret = this.getMediaSigningSecret();
    if (!secret) {
      throw new ServiceUnavailableException('Media signing secret is not configured.');
    }
    const parts = String(token || '').split('.');
    if (parts.length !== 2) {
      throw new UnauthorizedException('Malformed media token.');
    }
    const [body, sig] = parts;
    const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new UnauthorizedException('Invalid media token signature.');
    }
    let parsed: any;
    try {
      parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    } catch {
      throw new UnauthorizedException('Invalid media token payload.');
    }
    if (!parsed?.exp || Date.now() >= Number(parsed.exp)) {
      throw new UnauthorizedException(
        'Signed media link expired. Refresh evidence to generate a new link.',
      );
    }
    if (
      !['CUSTOMER', 'COMPANION'].includes(parsed.applicantType) ||
      !parsed.applicantId ||
      !parsed.slot
    ) {
      throw new UnauthorizedException('Incomplete media token claims.');
    }
    return parsed;
  }

  async getCaseEvidenceBundle(id: string, user: AuthStaffPayload) {
    const kycCase = await this.prisma.verificationCase.findUnique({
      where: { id },
      include: { auditTrail: { orderBy: { timestamp: 'asc' } } },
    });
    if (!kycCase) throw new NotFoundException('Verification case not found');
    await this.assertApplicantScope(kycCase, user);
    const live = await this.getApplicantEvidenceBundle(
      kycCase.applicantType,
      kycCase.applicantId,
      user,
    );
    return {
      data: {
        ...live.data,
        verificationCase: kycCase,
      },
    };
  }

  async getApplicantEvidenceBundle(rawType: string, applicantId: string, user: AuthStaffPayload) {
    const applicantType = String(rawType || '')
      .trim()
      .toUpperCase();
    if (!['CUSTOMER', 'COMPANION'].includes(applicantType)) {
      throw new BadRequestException('Applicant type must be CUSTOMER or COMPANION.');
    }
    await this.assertApplicantScope(
      { applicantType: applicantType as VerificationApplicantType, applicantId },
      user,
    );

    const internalSecret = (process.env.INTERNAL_SERVICE_SECRET || '').trim();
    const baseUrl =
      applicantType === 'COMPANION'
        ? (process.env.COMPANION_API_URL || '').trim().replace(/\/+$/, '')
        : (process.env.CUSTOMER_API_URL || '').trim().replace(/\/+$/, '');
    const upstreamPath =
      applicantType === 'COMPANION'
        ? `/api/v1/internal/companions/${encodeURIComponent(applicantId)}/review-evidence`
        : `/api/v1/internal/customers/${encodeURIComponent(applicantId)}/review-evidence`;

    let evidence: any = null;
    let sourceStatus: 'live' | 'partial' | 'unavailable' = 'unavailable';
    let sourceError: string | null = null;

    if (!internalSecret || !baseUrl) {
      sourceError = `${applicantType} backend internal URL or secret is not configured.`;
    } else {
      try {
        const res = await fetch(`${baseUrl}${upstreamPath}`, {
          headers: { 'X-Internal-Service-Key': internalSecret },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          sourceError = `${applicantType} backend returned HTTP ${res.status}.`;
        } else {
          const json: any = await res.json();
          evidence = json?.data ?? json;
          sourceStatus = 'live';
        }
      } catch (err: any) {
        sourceError = `Could not reach ${applicantType} backend: ${err?.message || 'timeout'}`;
      }
    }

    const tokenTtlMs = 5 * 60_000;
    const exp = Date.now() + tokenTtlMs;
    const signedMedia: Record<string, string | null> = {};
    if (evidence?.kyc) {
      const slotSource =
        applicantType === 'COMPANION'
          ? evidence.kyc.mediaFileIds || {}
          : evidence.kyc.mediaSlots || {};
      for (const [slot, val] of Object.entries(slotSource)) {
        if (!val || typeof val !== 'string') {
          signedMedia[slot] = null;
          continue;
        }
        const token = this.signMediaToken({
          adminId: user.sub,
          adminName: user.name,
          applicantType: applicantType as 'CUSTOMER' | 'COMPANION',
          applicantId,
          slot,
          ...(applicantType === 'COMPANION' ? { fileId: val } : {}),
          exp,
        });
        signedMedia[slot] = token
          ? `/api/verification/media/proxy?token=${encodeURIComponent(token)}`
          : null;
      }
    }

    const [cases, outboxEntries, auditLogs] = await Promise.all([
      this.prisma.verificationCase?.findMany
        ? this.prisma.verificationCase
            .findMany({
              where: {
                applicantType: applicantType as VerificationApplicantType,
                applicantId,
              },
              include: { auditTrail: { orderBy: { timestamp: 'desc' } } },
              orderBy: { submittedAt: 'desc' },
              take: 5,
            })
            .catch(() => [])
        : Promise.resolve([]),
      (this.prisma as any).adminSyncOutbox?.findMany
        ? (this.prisma as any).adminSyncOutbox
            .findMany({
              where: { resourceId: applicantId },
              orderBy: { createdAt: 'desc' },
              take: 10,
              select: {
                id: true,
                eventType: true,
                status: true,
                attempts: true,
                lastHttpStatus: true,
                lastError: true,
                createdAt: true,
                syncedAt: true,
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
      this.prisma.auditLog?.findMany
        ? this.prisma.auditLog
            .findMany({
              where: { resourceId: applicantId },
              orderBy: { timestamp: 'desc' },
              take: 25,
              select: {
                id: true,
                adminName: true,
                action: true,
                moduleAffected: true,
                timestamp: true,
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    return {
      data: {
        applicantType,
        applicantId,
        sourceStatus,
        sourceError,
        fetchedAt: new Date().toISOString(),
        tokenExpiresAt: new Date(exp).toISOString(),
        evidence,
        signedMedia,
        verificationCases: cases,
        outboxEntries,
        auditLogs,
      },
    };
  }

  async proxySignedMedia(token: string, res: Response) {
    const claims = this.verifyMediaToken(token);
    const internalSecret = (process.env.INTERNAL_SERVICE_SECRET || '').trim();
    const baseUrl =
      claims.applicantType === 'COMPANION'
        ? (process.env.COMPANION_API_URL || '').trim().replace(/\/+$/, '')
        : (process.env.CUSTOMER_API_URL || '').trim().replace(/\/+$/, '');
    if (!internalSecret || !baseUrl) {
      throw new ServiceUnavailableException('Upstream private media bridge is not configured.');
    }

    const upstreamPath =
      claims.applicantType === 'COMPANION'
        ? `/api/v1/internal/companions/${encodeURIComponent(claims.applicantId)}/private-media/${encodeURIComponent(claims.fileId || '')}`
        : `/api/v1/internal/customers/${encodeURIComponent(claims.applicantId)}/kyc/media/${encodeURIComponent(claims.slot)}`;

    // Immutable audit trail for every sensitive KYC media view
    await this.prisma.auditLog
      ?.create?.({
        data: {
          adminId: claims.adminId,
          adminName: claims.adminName || 'Admin Reviewer',
          action: 'VIEW_SENSITIVE_KYC_MEDIA',
          moduleAffected: 'verification',
          resourceType: claims.applicantType,
          resourceId: claims.applicantId,
          details: JSON.stringify({ slot: claims.slot }),
        },
      })
      .catch(() => {});

    const upstream = await fetch(`${baseUrl}${upstreamPath}`, {
      headers: { 'X-Internal-Service-Key': internalSecret },
      signal: AbortSignal.timeout(12_000),
    });
    if (!upstream.ok) {
      throw new NotFoundException(`Private media unavailable (upstream HTTP ${upstream.status}).`);
    }
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const bytes = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', 'inline');
    res.send(bytes);
  }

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

      // Fail-closed server-side approval guard: block incomplete, failed, or sandbox evidence.
      if (dto.decision === VerificationStatus.APPROVED) {
        const providerStr = `${String(kyc.provider || '')} ${String(kyc.reviewNotes || '')}`;
        if (/\[SANDBOX\]|\bsandbox\b|\bdemo\b|\btest\b/i.test(providerStr)) {
          throw new BadRequestException(
            'Sandbox or test verification evidence cannot be approved as live verified.',
          );
        }
        if (kyc.documentValid === false) {
          throw new BadRequestException('Cannot approve while document validity check failed.');
        }
        if (kyc.livenessPass === false) {
          throw new BadRequestException('Cannot approve while liveness verification failed.');
        }
        if (
          kyc.applicantType === VerificationApplicantType.CUSTOMER &&
          (!kyc.idDocumentUrl?.trim() || kyc.idDocumentUrl.trim().toLowerCase() === 'pending')
        ) {
          throw new BadRequestException(
            'Customer ID document evidence is required before approval.',
          );
        }
        if (!kyc.selfieUrl?.trim() || kyc.selfieUrl.trim().toLowerCase() === 'pending') {
          throw new BadRequestException('Selfie/liveness evidence is required before approval.');
        }
      }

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

    const mappedStatus =
      dto.decision === VerificationStatus.APPROVED
        ? 'approved'
        : dto.decision === VerificationStatus.REQUEST_RESUBMISSION
          ? 'resubmit_required'
          : 'rejected';

    const targetService =
      result.applicantType === VerificationApplicantType.COMPANION
        ? ('companion-backend' as const)
        : ('customer-backend' as const);
    const targetBase = (
      result.applicantType === VerificationApplicantType.COMPANION
        ? process.env.COMPANION_API_URL || ''
        : process.env.CUSTOMER_API_URL || ''
    ).replace(/\/+$/, '');
    const targetUrl =
      result.applicantType === VerificationApplicantType.COMPANION
        ? `${targetBase}/api/v1/internal/companions/${encodeURIComponent(result.applicantId)}/verification-decision`
        : `${targetBase}/api/v1/internal/bookings/customers/${encodeURIComponent(result.applicantId)}/verification-decision`;
    const payload = {
      status: mappedStatus,
      reason: dto.reason || dto.notes,
    };

    let downstreamSynced = false;
    let syncStatus: 'SYNCED' | 'PENDING' | 'FAILED' | 'BLOCKED' = 'BLOCKED';
    let outboxId: string | null = null;
    if (this.outbox && targetBase) {
      const dispatch = await this.outbox.dispatchDirect({
        eventType: `VERIFICATION_DECISION_${dto.decision}`,
        resourceType: 'VERIFICATION',
        resourceId: result.applicantId,
        targetService,
        targetUrl,
        idempotencyKey: `verif-decision:${result.id}:${dto.decision}:${result.decidedAt?.toISOString() || 'now'}`,
        payload,
      });
      outboxId = dispatch.outboxId;
      syncStatus = dispatch.syncStatus;
      downstreamSynced = dispatch.syncStatus === 'SYNCED';
    } else if (targetBase) {
      const internalSecret = process.env.INTERNAL_SERVICE_SECRET || '';
      if (internalSecret) {
        try {
          const res = await fetch(targetUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': internalSecret,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(12000),
          });
          downstreamSynced = res.ok;
          syncStatus = res.ok ? 'SYNCED' : 'FAILED';
          if (!res.ok) {
            this.logger.warn(
              `${result.applicantType} verification decision sync failed for ${result.applicantId}: HTTP ${res.status}`,
            );
          }
        } catch (err: any) {
          syncStatus = 'FAILED';
          this.logger.warn(
            `${result.applicantType} verification decision sync error for ${result.applicantId}: ${err?.message || 'unknown error'}`,
          );
        }
      }
    }

    return {
      data: result,
      downstreamSynced,
      meta: { downstreamSynced, syncStatus, outboxId },
      message: downstreamSynced
        ? `Case ${dto.decision.toLowerCase()}`
        : `Case ${dto.decision.toLowerCase()} in Admin (sync status: ${syncStatus}).`,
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
