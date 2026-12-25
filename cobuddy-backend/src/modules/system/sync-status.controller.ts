import { Controller, Get, Param, Post, Query } from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { Roles } from '@/common/decorators/auth.decorators';
import { AuditLog } from '@/common/decorators/audit-log.decorator';
import { PrismaService } from '@/prisma/prisma.module';
import { AdminOutboxService } from '@/modules/internal-sync/admin-outbox.service';

interface ServiceProbe {
  configured: boolean;
  reachable: boolean;
  httpStatus: number | null;
  latencyMs: number | null;
  error: string | null;
}

export type SyncAreaStatus = 'LIVE' | 'DEGRADED' | 'PARTIAL' | 'BLOCKED';

@Controller('system')
export class SyncStatusController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: AdminOutboxService,
  ) {}

  private async probeHealth(
    baseUrlRaw: string | undefined,
    path = '/health',
  ): Promise<ServiceProbe> {
    const baseUrl = (baseUrlRaw || '').trim().replace(/\/+$/, '');
    if (!baseUrl) {
      return {
        configured: false,
        reachable: false,
        httpStatus: null,
        latencyMs: null,
        error: 'Service URL not configured',
      };
    }
    const started = Date.now();
    try {
      const res = await fetch(`${baseUrl}${path}`, {
        method: 'GET',
        signal: AbortSignal.timeout(4000),
      });
      return {
        configured: true,
        reachable: res.ok,
        httpStatus: res.status,
        latencyMs: Date.now() - started,
        error: res.ok ? null : `HTTP ${res.status}`,
      };
    } catch (err: any) {
      return {
        configured: true,
        reachable: false,
        httpStatus: null,
        latencyMs: Date.now() - started,
        error: err?.name === 'TimeoutError' ? 'Timed out (>4s)' : 'Unreachable',
      };
    }
  }

  @Get('sync-status')
  async getSyncStatus() {
    const internalSecretConfigured = Boolean((process.env.INTERNAL_SERVICE_SECRET || '').trim());
    const [customerProbe, companionProbe, outboxSummary, pendingProfileChanges, pendingKycCases] =
      await Promise.all([
        this.probeHealth(process.env.CUSTOMER_API_URL),
        this.probeHealth(process.env.COMPANION_API_URL),
        this.outbox.getSummary(),
        (this.prisma as any).profileChangeRequest?.count
          ? (this.prisma as any).profileChangeRequest.count({
              where: { status: 'PENDING_REVIEW' },
            })
          : Promise.resolve(0),
        this.prisma.verificationCase?.count
          ? this.prisma.verificationCase.count({
              where: { status: 'PENDING_MANUAL_REVIEW' },
            })
          : Promise.resolve(0),
      ]);

    const bothHealthy = customerProbe.reachable && companionProbe.reachable;
    const anyHealthy = customerProbe.reachable || companionProbe.reachable;
    const outboxDegraded = outboxSummary.failed > 0 || outboxSummary.blocked > 0;

    const kycStatus: SyncAreaStatus = !internalSecretConfigured
      ? 'BLOCKED'
      : bothHealthy
        ? 'LIVE'
        : anyHealthy
          ? 'DEGRADED'
          : 'BLOCKED';
    const bansStatus: SyncAreaStatus = !internalSecretConfigured
      ? 'BLOCKED'
      : outboxDegraded
        ? 'DEGRADED'
        : bothHealthy
          ? 'LIVE'
          : anyHealthy
            ? 'DEGRADED'
            : 'BLOCKED';

    const areas: Array<{
      area: string;
      adminControls: string;
      status: SyncAreaStatus;
      note: string;
      latencyMs: number | null;
    }> = [
      {
        area: 'KYC & Companion Approval',
        adminControls: 'Approve / Reject / Request Resubmission',
        status: kycStatus,
        note: !internalSecretConfigured
          ? 'INTERNAL_SERVICE_SECRET missing — callbacks blocked.'
          : `${pendingKycCases} pending KYC case(s); direct overrides disabled.`,
        latencyMs: customerProbe.latencyMs ?? companionProbe.latencyMs,
      },
      {
        area: 'Profile & Photo Change Review',
        adminControls: 'Review locked identity / staged photo requests',
        status: kycStatus,
        note: `${pendingProfileChanges} pending request(s) across Customer & Companion.`,
        latencyMs: customerProbe.latencyMs ?? companionProbe.latencyMs,
      },
      {
        area: 'Bans, Suspensions & Outbox',
        adminControls: 'Suspend / Restore / Approve Appeal',
        status: bansStatus,
        note: `Outbox: ${outboxSummary.pending} pending, ${outboxSummary.failed} failed, ${outboxSummary.blocked} blocked, ${outboxSummary.synced} synced.`,
        latencyMs: companionProbe.latencyMs ?? customerProbe.latencyMs,
      },
      {
        area: 'Support Tickets & Replies',
        adminControls: 'Assign / Reply / Update Status',
        status: internalSecretConfigured && anyHealthy ? 'PARTIAL' : 'BLOCKED',
        note: bothHealthy
          ? 'Both backends reachable; replies dispatch S2S without durable outbox yet.'
          : 'One or more mobile backends unreachable or S2S key missing.',
        latencyMs: customerProbe.latencyMs,
      },
      {
        area: 'Bookings, Sessions & Reviews',
        adminControls: 'Monitor / Flag / Remove Review',
        status: anyHealthy ? 'PARTIAL' : 'DEGRADED',
        note: 'Inbound sync active; remote session-end & review-removal phone callbacks remain partial.',
        latencyMs: customerProbe.latencyMs,
      },
      {
        area: 'SOS & Safety Incidents',
        adminControls: 'Track / Acknowledge / Evidence Hold',
        status: anyHealthy ? 'PARTIAL' : 'DEGRADED',
        note: 'Alerts sync into Admin; resolved-status push callback to mobile pending.',
        latencyMs: null,
      },
      {
        area: 'Payouts & Refunds Settlement',
        adminControls: 'Review / Hold / Approve (markPaid & process = 503)',
        status: 'BLOCKED',
        note: 'Provider settlement webhook/payout rail not connected for live money. Safeguard intentionally blocks markPaid/process.',
        latencyMs: null,
      },
    ];

    return {
      data: {
        checkedAt: new Date().toISOString(),
        internalSecretConfigured,
        services: {
          customerBackend: customerProbe,
          companionBackend: companionProbe,
        },
        outbox: outboxSummary,
        queues: {
          pendingKycCases,
          pendingProfileChanges,
        },
        areas,
      },
    };
  }

  @Get('outbox')
  @Roles(StaffRole.SUPER_ADMIN, StaffRole.SUPPORT_LEAD, StaffRole.MODERATOR)
  async listOutbox(@Query('limit') limit?: string) {
    const parsed = Number(limit);
    const safeLimit = Number.isFinite(parsed) && parsed > 0 ? Math.min(100, parsed) : 40;
    const items = await this.outbox.listRecent(safeLimit);
    return { data: items };
  }

  @Post('outbox/:id/retry')
  @Roles(StaffRole.SUPER_ADMIN)
  @AuditLog({
    action: 'RETRY_SYNC_OUTBOX',
    module: 'system',
    resourceType: 'AdminSyncOutbox',
    resourceIdParam: 'id',
  })
  async retryOutbox(@Param('id') id: string) {
    const result = await this.outbox.retryOne(id);
    return {
      data: result,
      message:
        result.syncStatus === 'SYNCED'
          ? 'Outbox event synced successfully.'
          : `Retry finished with status ${result.syncStatus}${result.syncError ? `: ${result.syncError}` : ''}.`,
    };
  }
}
