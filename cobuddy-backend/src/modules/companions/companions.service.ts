import { Injectable, NotFoundException, ConflictException, Optional, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { PrismaService } from '@/prisma/prisma.module';
import { AdminOutboxService } from '@/modules/internal-sync/admin-outbox.service';
import { CompanionQueryDto } from './dto/companion-query.dto';
import { UpdateCompanionStatusDto } from './dto/update-status.dto';
import { UpdateCompanionVerificationDto } from './dto/update-verification.dto';
import { UpdateTrustScoreDto } from './dto/update-trust-score.dto';
import { PaginationQueryDto } from '@/common/dto/pagination.dto';
import { applyCityScope } from '@/common/guards/city-scope.guard';
import { Prisma } from '@prisma/client';
import { AuthStaffPayload } from '@/common/decorators/current-user.decorator';
import { COMPANION_PUBLIC_SELECT, BANK_ACCOUNT_PUBLIC_SELECT } from '@/common/public-selects';

export const PRESENCE_STALE_MS = 30 * 60 * 1000;

export type EffectivePresence =
  'AVAILABLE' | 'ONLINE_UNAVAILABLE' | 'STALE' | 'OFFLINE' | 'UNKNOWN';

export function computeEffectivePresence(
  companion: {
    isOnline?: boolean | null;
    isAvailable?: boolean | null;
    presenceUpdatedAt?: Date | string | null;
    lastActiveAt?: Date | string | null;
  },
  nowMs = Date.now(),
): { effectivePresence: EffectivePresence; isStale: boolean; lastSeenAt: string | null } {
  const rawTs = companion.presenceUpdatedAt ?? companion.lastActiveAt ?? null;
  const parsedMs = rawTs ? new Date(rawTs).getTime() : Number.NaN;
  const hasTimestamp = Number.isFinite(parsedMs);
  const lastSeenAt = hasTimestamp ? new Date(parsedMs).toISOString() : null;

  if (!hasTimestamp && companion.isOnline !== true && companion.isOnline !== false) {
    return { effectivePresence: 'UNKNOWN', isStale: false, lastSeenAt: null };
  }
  if (!hasTimestamp && companion.isOnline === false) {
    return { effectivePresence: 'OFFLINE', isStale: false, lastSeenAt: null };
  }
  const isStale = hasTimestamp ? nowMs - parsedMs > PRESENCE_STALE_MS : false;
  if (companion.isOnline === true) {
    if (isStale) return { effectivePresence: 'STALE', isStale: true, lastSeenAt };
    if (companion.isAvailable === true) {
      return { effectivePresence: 'AVAILABLE', isStale: false, lastSeenAt };
    }
    return { effectivePresence: 'ONLINE_UNAVAILABLE', isStale: false, lastSeenAt };
  }
  if (companion.isOnline === false) {
    return { effectivePresence: 'OFFLINE', isStale, lastSeenAt };
  }
  return { effectivePresence: 'UNKNOWN', isStale, lastSeenAt };
}

@Injectable()
export class CompanionsService {
  private readonly logger = new Logger(CompanionsService.name);

  constructor(
    private prisma: PrismaService,
    @Optional() private readonly outbox?: AdminOutboxService,
  ) {}

  private withPresence<T extends Record<string, any>>(item: T, nowMs = Date.now()) {
    const derived = computeEffectivePresence(item, nowMs);
    return {
      ...item,
      isOnline: Boolean(item.isOnline),
      isAvailable: Boolean(item.isAvailable),
      presenceReason: item.presenceReason ?? null,
      presenceUpdatedAt: item.presenceUpdatedAt ?? null,
      lastActiveAt: item.lastActiveAt ?? null,
      effectivePresence: derived.effectivePresence,
      isPresenceStale: derived.isStale,
      lastSeenAt: derived.lastSeenAt,
    };
  }

  async findAll(q: CompanionQueryDto, req: any) {
    const nowMs = Date.now();
    const staleCutoff = new Date(nowMs - PRESENCE_STALE_MS);
    const andClauses: Prisma.CompanionWhereInput[] = [];

    let where: Prisma.CompanionWhereInput = {};
    if (q.status) where.status = q.status;
    if (q.verificationStatus) where.verificationStatus = q.verificationStatus;
    if (q.cityId) where.cityId = q.cityId;
    if (q.minTrustScore) where.trustScore = { gte: q.minTrustScore };
    if (q.minEarnings) where.totalEarnings = { gte: q.minEarnings };
    if (q.search) {
      where.OR = [
        { name: { contains: q.search, mode: 'insensitive' } },
        { phone: { contains: q.search } },
        { email: { contains: q.search, mode: 'insensitive' } },
        { id: { contains: q.search, mode: 'insensitive' } },
      ];
    }
    if (q.presence === 'AVAILABLE') {
      andClauses.push({
        isOnline: true,
        isAvailable: true,
        presenceUpdatedAt: { gte: staleCutoff },
      });
    } else if (q.presence === 'ONLINE_UNAVAILABLE') {
      andClauses.push({
        isOnline: true,
        isAvailable: false,
        presenceUpdatedAt: { gte: staleCutoff },
      });
    } else if (q.presence === 'ONLINE') {
      andClauses.push({ isOnline: true, presenceUpdatedAt: { gte: staleCutoff } });
    } else if (q.presence === 'STALE') {
      andClauses.push({
        isOnline: true,
        OR: [{ presenceUpdatedAt: null }, { presenceUpdatedAt: { lt: staleCutoff } }],
      });
    } else if (q.presence === 'OFFLINE') {
      andClauses.push({ isOnline: false, presenceUpdatedAt: { not: null } });
    } else if (q.presence === 'UNKNOWN') {
      andClauses.push({ isOnline: false, presenceUpdatedAt: null });
    }
    if (andClauses.length > 0) {
      where.AND = andClauses;
    }
    where = applyCityScope(where, req);

    const [totalItems, list] = await this.prisma.$transaction([
      this.prisma.companion.count({ where }),
      this.prisma.companion.findMany({
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        select: {
          ...COMPANION_PUBLIC_SELECT,
          city: { select: { id: true, name: true } },
        },
      }),
    ]);
    const totalPages = Math.ceil(totalItems / q.pageSize);
    return {
      data: list.map((item) => this.withPresence(item, nowMs)),
      meta: {
        page: q.page,
        pageSize: q.pageSize,
        totalItems,
        totalPages,
        hasNext: q.page < totalPages,
        hasPrevious: q.page > 1,
      },
    };
  }

  async findOne(id: string) {
    const companion = await this.prisma.companion.findUnique({
      where: { id },
      select: {
        ...COMPANION_PUBLIC_SELECT,
        city: { select: { id: true, name: true } },
        wallet: true,
        bankAccounts: { select: BANK_ACCOUNT_PUBLIC_SELECT },
      },
    });
    if (!companion) throw new NotFoundException('Companion not found');
    return { data: this.withPresence(companion) };
  }

  async updateStatus(id: string, dto: UpdateCompanionStatusDto) {
    const companion = await this.prisma.companion.findUnique({ where: { id } });
    if (!companion) throw new NotFoundException('Companion not found');

    const isBanned = dto.status === 'SUSPENDED' || dto.status === 'BANNED';
    const companionApiUrl = (process.env.COMPANION_API_URL || '').trim().replace(/\/+$/, '');
    const idempotencyKey = `companion-status:${id}:${dto.status}:${randomUUID()}`;
    const targetUrl = `${companionApiUrl || 'http://unconfigured-companion-backend'}/api/v1/internal/companions/${encodeURIComponent(id)}/ban`;
    const outboxInput = {
      eventType: 'COMPANION_STATUS_UPDATE',
      resourceType: 'COMPANION' as const,
      resourceId: id,
      targetService: 'companion-backend' as const,
      targetUrl,
      idempotencyKey,
      payload: {
        isBanned,
        status: dto.status,
        reason: `Account status updated to ${dto.status} by Admin`,
        phone: companion.phone,
      },
    };

    let updated: any;
    let outboxId: string | null = null;
    if (typeof this.prisma.$transaction === 'function' && this.outbox) {
      const txResult = await this.prisma.$transaction(async (tx) => {
        const record = await tx.companion.update({
          where: { id },
          data: { status: dto.status },
          select: COMPANION_PUBLIC_SELECT,
        });
        const entry = await this.outbox!.enqueueInTx(tx, outboxInput);
        return { record, entry };
      });
      updated = txResult.record;
      outboxId = txResult.entry?.id ?? null;
    } else {
      updated = await this.prisma.companion.update({
        where: { id },
        data: { status: dto.status },
        select: COMPANION_PUBLIC_SELECT,
      });
    }

    let syncStatus: 'SYNCED' | 'PENDING' | 'FAILED' | 'BLOCKED' = 'BLOCKED';
    let syncError: string | null = null;
    if (!companionApiUrl) {
      syncError = 'COMPANION_API_URL is not configured on Admin backend.';
      this.logger.warn(`Companion ${id} status sync blocked: ${syncError}`);
      if (outboxId && (this.prisma as any)?.adminSyncOutbox?.update) {
        await this.prisma.adminSyncOutbox.update({
          where: { id: outboxId },
          data: { status: 'BLOCKED', lastError: syncError },
        });
      }
    } else if (outboxId && this.outbox) {
      const dispatch = await this.outbox.dispatchById(outboxId);
      syncStatus = dispatch.syncStatus;
      syncError = dispatch.syncError;
    } else if (this.outbox) {
      const dispatch = await this.outbox.dispatchDirect(outboxInput);
      syncStatus = dispatch.syncStatus;
      syncError = dispatch.syncError;
    } else {
      const secret = (process.env.INTERNAL_SERVICE_SECRET || '').trim();
      if (!secret) {
        syncStatus = 'BLOCKED';
        syncError = 'INTERNAL_SERVICE_SECRET is not configured on Admin backend.';
      } else {
        try {
          const res = await fetch(targetUrl, {
            method: 'POST',
            signal: AbortSignal.timeout(8000),
            headers: {
              'Content-Type': 'application/json',
              'X-Internal-Service-Key': secret,
              'X-Idempotency-Key': idempotencyKey,
            },
            body: JSON.stringify(outboxInput.payload),
          });
          if (!res.ok) {
            syncStatus = 'FAILED';
            syncError = `companion-backend returned HTTP ${res.status}`;
          } else {
            syncStatus = 'SYNCED';
          }
        } catch (e: any) {
          syncStatus = 'FAILED';
          syncError = String(e?.message || 'Failed to reach companion-backend').slice(0, 180);
        }
      }
    }

    const message =
      syncStatus === 'SYNCED'
        ? `Companion status updated to ${dto.status} and synced to mobile app.`
        : `Companion status saved as ${dto.status} locally, but mobile sync is ${syncStatus}${syncError ? ` (${syncError})` : ''}. Queued for retry.`;

    return {
      data: this.withPresence(updated),
      meta: { syncStatus, syncError, outboxId },
      syncStatus,
      syncError,
      outboxId,
      message,
    };
  }

  async updateVerificationStatus(_id: string, _dto: UpdateCompanionVerificationDto) {
    throw new ConflictException(
      'Direct verification status overrides are disabled. Review evidence and decide via the Verification Queue (/verification) so the decision syncs authoritatively to the Companion app.',
    );
  }

  async updateTrustScore(id: string, dto: UpdateTrustScoreDto, _admin: AuthStaffPayload) {
    const companion = await this.prisma.companion.findUnique({ where: { id } });
    if (!companion) throw new NotFoundException('Companion not found');

    const result = await this.prisma.$transaction(async (tx) => {
      const historyEntry = await tx.trustScoreHistoryEntry.create({
        data: {
          companionId: id,
          oldScore: companion.trustScore,
          newScore: dto.newScore,
          reason: dto.reason,
          reasonCategory: 'admin_override',
        },
      });
      const updatedCompanion = await tx.companion.update({
        where: { id },
        data: { trustScore: dto.newScore },
        select: COMPANION_PUBLIC_SELECT,
      });
      return { companion: updatedCompanion, historyEntry };
    });

    return {
      data: result,
      message: `Trust score updated from ${companion.trustScore} to ${dto.newScore}`,
    };
  }

  async getPayouts(id: string, q: PaginationQueryDto) {
    const companion = await this.prisma.companion.findUnique({ where: { id } });
    if (!companion) throw new NotFoundException('Companion not found');

    const where = { companionId: id };
    const [totalItems, list] = await this.prisma.$transaction([
      this.prisma.payout.count({ where }),
      this.prisma.payout.findMany({
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          bankAccount: {
            select: { id: true, accountName: true, accountLast4: true, ifscCode: true },
          },
        },
      }),
    ]);
    const totalPages = Math.ceil(totalItems / q.pageSize);
    return {
      data: list,
      meta: {
        page: q.page,
        pageSize: q.pageSize,
        totalItems,
        totalPages,
        hasNext: q.page < totalPages,
        hasPrevious: q.page > 1,
      },
    };
  }

  async getReviews(id: string, q: PaginationQueryDto) {
    const companion = await this.prisma.companion.findUnique({ where: { id } });
    if (!companion) throw new NotFoundException('Companion not found');

    const where = { toCompanionId: id };
    const [totalItems, list] = await this.prisma.$transaction([
      this.prisma.review.count({ where }),
      this.prisma.review.findMany({
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: { createdAt: 'desc' },
        include: {
          byCustomer: { select: { id: true, name: true, profilePicUrl: true } },
        },
      }),
    ]);
    const totalPages = Math.ceil(totalItems / q.pageSize);
    return {
      data: list,
      meta: {
        page: q.page,
        pageSize: q.pageSize,
        totalItems,
        totalPages,
        hasNext: q.page < totalPages,
        hasPrevious: q.page > 1,
      },
    };
  }

  async getBankAccounts(id: string) {
    const companion = await this.prisma.companion.findUnique({ where: { id } });
    if (!companion) throw new NotFoundException('Companion not found');

    const list = await this.prisma.bankAccount.findMany({
      where: { companionId: id },
      select: BANK_ACCOUNT_PUBLIC_SELECT,
      orderBy: { createdAt: 'desc' },
    });
    return { data: list };
  }

  async approveBankAccount(companionId: string, bankId: string) {
    const companion = await this.prisma.companion.findUnique({ where: { id: companionId } });
    if (!companion) throw new NotFoundException('Companion not found');

    const bankAccount = await this.prisma.bankAccount.findUnique({
      where: { id: bankId, companionId },
    });
    if (!bankAccount) throw new NotFoundException('Bank account not found');

    const updated = await this.prisma.bankAccount.update({
      where: { id: bankId },
      data: { verified: true },
      select: BANK_ACCOUNT_PUBLIC_SELECT,
    });
    return { data: updated, message: 'Bank account approved' };
  }
}
