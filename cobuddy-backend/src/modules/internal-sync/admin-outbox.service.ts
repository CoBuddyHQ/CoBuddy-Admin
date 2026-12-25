import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.module';

export type OutboxSyncStatus = 'SYNCED' | 'PENDING' | 'FAILED' | 'BLOCKED';

export interface OutboxEnqueueInput {
  eventType: string;
  resourceType: 'COMPANION' | 'CUSTOMER' | 'VERIFICATION' | 'PROFILE_CHANGE';
  resourceId: string;
  targetService: 'companion-backend' | 'customer-backend';
  targetUrl: string;
  payload: Record<string, unknown>;
  idempotencyKey: string;
}

export interface OutboxDispatchResult {
  outboxId: string | null;
  syncStatus: OutboxSyncStatus;
  httpStatus: number | null;
  syncError: string | null;
}

const MAX_AUTO_ATTEMPTS = 6;
const RETRY_INTERVAL_MS = 60_000;

@Injectable()
export class AdminOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AdminOutboxService.name);
  private retryTimer: NodeJS.Timeout | null = null;
  private retryRunning = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.DISABLE_OUTBOX_TIMER === 'true') {
      return;
    }
    this.retryTimer = setInterval(() => {
      void this.retryPending(15).catch((err) => {
        this.logger.warn(`Outbox retry sweep error: ${err?.message || 'unknown'}`);
      });
    }, RETRY_INTERVAL_MS);
    this.retryTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.retryTimer) {
      clearInterval(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private getInternalSecret(): string | null {
    const raw = (process.env.INTERNAL_SERVICE_SECRET || '').trim();
    return raw.length > 0 ? raw : null;
  }

  private computeNextRetry(attempts: number): Date {
    const delayMinutes = Math.min(60, Math.pow(2, Math.max(0, attempts - 1)));
    return new Date(Date.now() + delayMinutes * 60_000);
  }

  private hasOutboxTable(): boolean {
    return Boolean((this.prisma as any)?.adminSyncOutbox?.create);
  }

  async enqueueInTx(
    tx: Prisma.TransactionClient,
    input: OutboxEnqueueInput,
  ): Promise<{ id: string } | null> {
    const outbox = (tx as any)?.adminSyncOutbox;
    if (!outbox?.create) return null;
    return outbox.create({
      data: {
        eventType: input.eventType,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        targetService: input.targetService,
        targetUrl: input.targetUrl,
        payload: input.payload as Prisma.InputJsonValue,
        idempotencyKey: input.idempotencyKey,
        status: 'PENDING',
        attempts: 0,
        nextRetryAt: new Date(),
      },
      select: { id: true },
    });
  }

  async dispatchById(outboxId: string): Promise<OutboxDispatchResult> {
    if (!this.hasOutboxTable()) {
      return {
        outboxId: null,
        syncStatus: 'BLOCKED',
        httpStatus: null,
        syncError: 'AdminSyncOutbox table client unavailable.',
      };
    }

    const row = await this.prisma.adminSyncOutbox.findUnique({ where: { id: outboxId } });
    if (!row) {
      throw new NotFoundException('Outbox item not found');
    }
    if (row.status === 'SYNCED') {
      return {
        outboxId: row.id,
        syncStatus: 'SYNCED',
        httpStatus: row.lastHttpStatus,
        syncError: null,
      };
    }

    const secret = this.getInternalSecret();
    if (!secret) {
      const msg = 'INTERNAL_SERVICE_SECRET is not configured on Admin backend.';
      await this.prisma.adminSyncOutbox.update({
        where: { id: row.id },
        data: {
          status: 'BLOCKED',
          lastError: msg,
          nextRetryAt: this.computeNextRetry(row.attempts + 1),
        },
      });
      this.logger.warn(
        `Outbox ${row.id} (${row.eventType}) blocked: missing INTERNAL_SERVICE_SECRET`,
      );
      return { outboxId: row.id, syncStatus: 'BLOCKED', httpStatus: null, syncError: msg };
    }

    const attempt = row.attempts + 1;
    const bodyObj =
      row.payload && typeof row.payload === 'object' && !Array.isArray(row.payload)
        ? (row.payload as Record<string, unknown>)
        : {};
    try {
      const res = await fetch(row.targetUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Service-Key': secret,
          'X-Idempotency-Key': row.idempotencyKey,
        },
        body: JSON.stringify({
          ...bodyObj,
          idempotencyKey: row.idempotencyKey,
          eventTimestamp: row.createdAt.toISOString(),
        }),
      });

      if (res.ok) {
        await this.prisma.adminSyncOutbox.update({
          where: { id: row.id },
          data: {
            status: 'SYNCED',
            attempts: attempt,
            lastHttpStatus: res.status,
            lastError: null,
            syncedAt: new Date(),
          },
        });
        return { outboxId: row.id, syncStatus: 'SYNCED', httpStatus: res.status, syncError: null };
      }

      const errorText = `${row.targetService} returned HTTP ${res.status}`;
      await this.prisma.adminSyncOutbox.update({
        where: { id: row.id },
        data: {
          status: 'FAILED',
          attempts: attempt,
          lastHttpStatus: res.status,
          lastError: errorText,
          nextRetryAt: this.computeNextRetry(attempt),
        },
      });
      this.logger.warn(`Outbox ${row.id} (${row.eventType}) failed: ${errorText}`);
      return {
        outboxId: row.id,
        syncStatus: 'FAILED',
        httpStatus: res.status,
        syncError: errorText,
      };
    } catch (err: any) {
      const safeErr =
        err?.name === 'TimeoutError' || err?.name === 'AbortError'
          ? `${row.targetService} request timed out after 8s`
          : String(err?.message || 'Network error dispatching S2S sync').slice(0, 180);
      await this.prisma.adminSyncOutbox.update({
        where: { id: row.id },
        data: {
          status: 'FAILED',
          attempts: attempt,
          lastError: safeErr,
          nextRetryAt: this.computeNextRetry(attempt),
        },
      });
      this.logger.warn(`Outbox ${row.id} (${row.eventType}) error: ${safeErr}`);
      return { outboxId: row.id, syncStatus: 'FAILED', httpStatus: null, syncError: safeErr };
    }
  }

  /** Fallback direct dispatch (used when no outbox table client is wired, e.g. legacy mocks). */
  async dispatchDirect(input: OutboxEnqueueInput): Promise<OutboxDispatchResult> {
    const secret = this.getInternalSecret();
    if (!secret) {
      const msg = 'INTERNAL_SERVICE_SECRET is not configured on Admin backend.';
      this.logger.warn(`Direct S2S ${input.eventType} blocked: missing INTERNAL_SERVICE_SECRET`);
      return { outboxId: null, syncStatus: 'BLOCKED', httpStatus: null, syncError: msg };
    }
    try {
      const res = await fetch(input.targetUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Service-Key': secret,
          'X-Idempotency-Key': input.idempotencyKey,
        },
        body: JSON.stringify({
          ...input.payload,
          idempotencyKey: input.idempotencyKey,
          eventTimestamp: new Date().toISOString(),
        }),
      });
      if (!res.ok) {
        return {
          outboxId: null,
          syncStatus: 'FAILED',
          httpStatus: res.status,
          syncError: `${input.targetService} returned HTTP ${res.status}`,
        };
      }
      return { outboxId: null, syncStatus: 'SYNCED', httpStatus: res.status, syncError: null };
    } catch (err: any) {
      const safeErr =
        err?.name === 'TimeoutError' || err?.name === 'AbortError'
          ? `${input.targetService} request timed out after 8s`
          : String(err?.message || 'Network error dispatching S2S sync').slice(0, 180);
      return { outboxId: null, syncStatus: 'FAILED', httpStatus: null, syncError: safeErr };
    }
  }

  async retryPending(limit = 20): Promise<{ checked: number; synced: number; failed: number }> {
    if (this.retryRunning || !this.hasOutboxTable()) {
      return { checked: 0, synced: 0, failed: 0 };
    }
    this.retryRunning = true;
    try {
      const due = await this.prisma.adminSyncOutbox.findMany({
        where: {
          status: { in: ['PENDING', 'FAILED'] },
          attempts: { lt: MAX_AUTO_ATTEMPTS },
          nextRetryAt: { lte: new Date() },
        },
        orderBy: { nextRetryAt: 'asc' },
        take: limit,
        select: { id: true },
      });
      let synced = 0;
      let failed = 0;
      for (const item of due) {
        const result = await this.dispatchById(item.id);
        if (result.syncStatus === 'SYNCED') synced++;
        else failed++;
      }
      return { checked: due.length, synced, failed };
    } finally {
      this.retryRunning = false;
    }
  }

  async retryOne(id: string): Promise<OutboxDispatchResult> {
    return this.dispatchById(id);
  }

  async getSummary(): Promise<{
    pending: number;
    failed: number;
    blocked: number;
    synced: number;
  }> {
    if (!this.hasOutboxTable()) {
      return { pending: 0, failed: 0, blocked: 0, synced: 0 };
    }
    const grouped = await this.prisma.adminSyncOutbox.groupBy({
      by: ['status'],
      _count: { status: true },
    });
    const out = { pending: 0, failed: 0, blocked: 0, synced: 0 };
    for (const row of grouped) {
      if (row.status === 'PENDING') out.pending = row._count.status;
      else if (row.status === 'FAILED') out.failed = row._count.status;
      else if (row.status === 'BLOCKED') out.blocked = row._count.status;
      else if (row.status === 'SYNCED') out.synced = row._count.status;
    }
    return out;
  }

  async listRecent(limit = 40) {
    if (!this.hasOutboxTable()) return [];
    return this.prisma.adminSyncOutbox.findMany({
      orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, limit)),
      select: {
        id: true,
        eventType: true,
        resourceType: true,
        resourceId: true,
        targetService: true,
        status: true,
        attempts: true,
        lastHttpStatus: true,
        lastError: true,
        nextRetryAt: true,
        syncedAt: true,
        createdAt: true,
      },
    });
  }
}
