import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { BookingStatus, Prisma, RefundStatus, SOSStatus } from '@prisma/client';
import { PrismaService } from '@/prisma/prisma.module';
import { AuthStaffPayload } from '@/common/decorators/current-user.decorator';
import { cityWhere } from '@/common/auth/city-scope';
import { MatchmakingConfigDto } from './dto/matchmaking-config.dto';
import { OverrideDisputeRefundDto, UpdateDisputeStatusDto } from './dto/dispute.dto';
import { SessionsRealtimeService } from '@/modules/internal-sync/sessions-realtime.service';
import {
  ENDED_SESSION_STATUSES,
  resolveParticipantSummary,
  SessionSummaryDto,
  STARTED_ACTIVE_STATUSES,
  summarizeBookingSession,
  UpstreamIdentityRecord,
} from './session-view.util';

const IDENTITY_CACHE_TTL_MS = 30_000;

const bookingInclude = {
  customer: { select: { id: true, name: true } },
  companion: { select: { id: true, name: true } },
  venue: true,
  disputes: { select: { refundAmount: true } },
};

@Injectable()
export class OperationsApiService {
  private readonly identityCache = new Map<
    string,
    { record: UpstreamIdentityRecord; expiresAt: number }
  >();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly sessionsRealtime?: SessionsRealtimeService,
  ) {}

  async getMatchmakingConfig() {
    const config = await this.prisma.appConfig.findUnique({
      where: { configKey: 'operations.matchmaking' },
    });
    const data = config?.value ?? {
      maxSearchRadiusKm: 25,
      priorityAlgorithm: 'RATING_BASED',
      allowCrossCityBooking: false,
      minRatingThreshold: 3.5,
    };
    return { data, message: 'Matchmaking config fetched' };
  }

  async updateMatchmakingConfig(dto: MatchmakingConfigDto) {
    const value = {
      maxSearchRadiusKm: dto.maxSearchRadiusKm,
      priorityAlgorithm: dto.priorityAlgorithm,
      allowCrossCityBooking: dto.allowCrossCityBooking,
      minRatingThreshold: dto.minRatingThreshold,
    };
    const config = await this.prisma.appConfig.upsert({
      where: { configKey: 'operations.matchmaking' },
      create: {
        configKey: 'operations.matchmaking',
        value,
        description: 'Matchmaking settings managed by operations',
      },
      update: { value },
    });
    return { data: config.value, message: 'Matchmaking config updated' };
  }

  private bookingScope(user: AuthStaffPayload): Prisma.BookingWhereInput {
    return cityWhere(user);
  }

  async listBookings(statuses: BookingStatus[], user: AuthStaffPayload) {
    const rows = await this.prisma.booking.findMany({
      where: { ...this.bookingScope(user), status: { in: statuses } },
      include: bookingInclude,
      orderBy: { startTime: 'desc' },
      take: 500,
    });

    const isLiveQuery = statuses.some((s) =>
      (
        [
          BookingStatus.ARRIVING,
          BookingStatus.IN_PROGRESS,
          BookingStatus.EXTENDED,
        ] as BookingStatus[]
      ).includes(s),
    );

    if (!isLiveQuery || rows.length === 0 || !this.prisma.sessionAuditLog?.findMany) {
      return { data: rows, message: 'Bookings fetched' };
    }

    const bookingIds = rows.map((b) => b.id);
    const allLogs = await this.prisma.sessionAuditLog.findMany({
      where: {
        bookingId: { in: bookingIds },
      },
      orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
    });

    const resolvedIdentities = await this.resolveParticipantIdentities(rows);
    const logsByBooking = new Map<string, (typeof allLogs)[number][]>();
    const latestLocationByBooking = new Map<string, (typeof allLogs)[number]>();
    for (const log of allLogs) {
      const list = logsByBooking.get(log.bookingId);
      if (list) list.push(log);
      else logsByBooking.set(log.bookingId, [log]);

      if (
        (log.eventType === 'LIVE_LOCATION_PING' || log.eventType === 'LIVE_LOCATION_STOPPED') &&
        !latestLocationByBooking.has(log.bookingId)
      ) {
        latestLocationByBooking.set(log.bookingId, log);
      }
    }

    const nowMs = Date.now();
    const enriched = rows.map((booking) => {
      const bookingLogs = logsByBooking.get(booking.id) ?? [];
      const customerSummary = resolveParticipantSummary(
        booking.customerId,
        'CUSTOMER',
        booking.customer?.name,
        booking.customerId ? resolvedIdentities.customers.get(booking.customerId) : null,
      );
      const companionSummary = resolveParticipantSummary(
        booking.companionId,
        'COMPANION',
        booking.companion?.name,
        booking.companionId ? resolvedIdentities.companions.get(booking.companionId) : null,
      );
      const sessionSummary = summarizeBookingSession(
        booking,
        bookingLogs,
        customerSummary,
        companionSummary,
      );

      const log = latestLocationByBooking.get(booking.id);
      if (!log) {
        return {
          ...booking,
          customer: { id: customerSummary.id, name: customerSummary.name },
          companion: booking.companionId
            ? { id: companionSummary.id, name: companionSummary.name }
            : null,
          sessionId: sessionSummary.sessionId,
          sessionSummary,
          liveLocation: null,
        };
      }
      const details =
        log.details && typeof log.details === 'object' ? (log.details as Record<string, any>) : {};
      if (log.eventType === 'LIVE_LOCATION_STOPPED' || details.consentGranted === false) {
        return {
          ...booking,
          customer: { id: customerSummary.id, name: customerSummary.name },
          companion: booking.companionId
            ? { id: companionSummary.id, name: companionSummary.name }
            : null,
          sessionId: sessionSummary.sessionId,
          sessionSummary,
          liveLocation: {
            active: false,
            consentGranted: false,
            stoppedAt: log.timestamp.toISOString(),
            reason: String(details.reason || 'stopped'),
          },
        };
      }

      const rawLat =
        typeof details.latitude === 'number'
          ? details.latitude
          : typeof details.latitude === 'string' && details.latitude.trim() !== ''
            ? Number(details.latitude.trim())
            : NaN;
      const rawLng =
        typeof details.longitude === 'number'
          ? details.longitude
          : typeof details.longitude === 'string' && details.longitude.trim() !== ''
            ? Number(details.longitude.trim())
            : NaN;
      const lat = rawLat;
      const lng = rawLng;
      if (
        !Number.isFinite(lat) ||
        Math.abs(lat) > 90 ||
        !Number.isFinite(lng) ||
        Math.abs(lng) > 180 ||
        (lat === 0 && lng === 0)
      ) {
        return {
          ...booking,
          customer: { id: customerSummary.id, name: customerSummary.name },
          companion: booking.companionId
            ? { id: companionSummary.id, name: companionSummary.name }
            : null,
          sessionId: sessionSummary.sessionId,
          sessionSummary,
          liveLocation: null,
        };
      }

      const ageMs = Math.max(0, nowMs - log.timestamp.getTime());
      const ageSeconds = Math.floor(ageMs / 1000);
      return {
        ...booking,
        customer: { id: customerSummary.id, name: customerSummary.name },
        companion: booking.companionId
          ? { id: companionSummary.id, name: companionSummary.name }
          : null,
        sessionId: sessionSummary.sessionId,
        sessionSummary,
        liveLocation: {
          active: true,
          consentGranted: true,
          latitude: lat,
          longitude: lng,
          accuracy:
            typeof details.accuracy === 'number' && Number.isFinite(details.accuracy)
              ? details.accuracy
              : null,
          provider: details.provider || null,
          actorType: log.actorType || null,
          updatedAt: log.timestamp.toISOString(),
          ageSeconds,
          isStale: ageSeconds > 45,
        },
      };
    });

    return { data: enriched, message: 'Bookings fetched' };
  }

  private async fetchIdentityFromUpstream(
    id: string,
    accountType: 'CUSTOMER' | 'COMPANION',
  ): Promise<UpstreamIdentityRecord | null> {
    const cacheKey = `${accountType}:${id}`;
    const cached = this.identityCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.record;
    }

    const secret = process.env.INTERNAL_SERVICE_SECRET?.trim();
    if (
      !secret ||
      (process.env.NODE_ENV === 'test' && process.env.ALLOW_UPSTREAM_IDENTITY_IN_TEST !== '1')
    ) {
      return null;
    }

    const baseUrl =
      accountType === 'CUSTOMER'
        ? (process.env.CUSTOMER_API_URL || '').trim().replace(/\/+$/, '')
        : (process.env.COMPANION_API_URL || '').trim().replace(/\/+$/, '');
    if (!baseUrl) return null;

    const primaryUrl =
      accountType === 'CUSTOMER'
        ? `${baseUrl}/api/v1/internal/bookings/customers/${encodeURIComponent(id)}/identity`
        : `${baseUrl}/api/v1/internal/companions/${encodeURIComponent(id)}/identity`;

    try {
      let res = await fetch(primaryUrl, {
        headers: { 'X-Internal-Service-Key': secret },
        signal: AbortSignal.timeout(2500),
      });
      if (accountType === 'COMPANION' && res.status === 404) {
        res = await fetch(`${baseUrl}/api/v1/internal/companions/${encodeURIComponent(id)}`, {
          headers: { 'X-Internal-Service-Key': secret },
          signal: AbortSignal.timeout(2500),
        });
      }
      if (!res.ok) {
        if (res.status === 404) {
          const notFoundRecord: UpstreamIdentityRecord = {
            id,
            name: null,
            accountType,
            found: false,
            deleted: false,
          };
          this.identityCache.set(cacheKey, {
            record: notFoundRecord,
            expiresAt: Date.now() + IDENTITY_CACHE_TTL_MS,
          });
          return notFoundRecord;
        }
        return null;
      }

      const raw = (await res.json()) as any;
      const body = raw?.data && typeof raw.data === 'object' ? raw.data : raw;
      const record: UpstreamIdentityRecord = {
        id,
        name:
          (typeof body?.name === 'string' && body.name.trim()) ||
          (typeof body?.displayName === 'string' && body.displayName.trim()) ||
          null,
        accountType,
        found: body?.found !== false,
        deleted: Boolean(body?.deleted),
      };
      this.identityCache.set(cacheKey, {
        record,
        expiresAt: Date.now() + IDENTITY_CACHE_TTL_MS,
      });
      return record;
    } catch {
      return null;
    }
  }

  private async resolveParticipantIdentities(bookings: any[]) {
    const customerIds = Array.from(
      new Set(bookings.map((b) => b.customerId).filter((v): v is string => Boolean(v))),
    );
    const companionIds = Array.from(
      new Set(bookings.map((b) => b.companionId).filter((v): v is string => Boolean(v))),
    );

    const customers = new Map<string, UpstreamIdentityRecord>();
    const companions = new Map<string, UpstreamIdentityRecord>();

    await Promise.all([
      ...customerIds.map(async (id) => {
        const resolved = await this.fetchIdentityFromUpstream(id, 'CUSTOMER');
        if (resolved) {
          customers.set(id, resolved);
          const local = bookings.find((b) => b.customerId === id)?.customer;
          if (
            resolved.found &&
            !resolved.deleted &&
            resolved.name &&
            local?.name !== resolved.name &&
            this.prisma.customer?.update
          ) {
            void this.prisma.customer
              .update({ where: { id }, data: { name: resolved.name } })
              .catch(() => {});
          }
        }
      }),
      ...companionIds.map(async (id) => {
        const resolved = await this.fetchIdentityFromUpstream(id, 'COMPANION');
        if (resolved) {
          companions.set(id, resolved);
          const local = bookings.find((b) => b.companionId === id)?.companion;
          if (
            resolved.found &&
            !resolved.deleted &&
            resolved.name &&
            local?.name !== resolved.name &&
            this.prisma.companion?.update
          ) {
            void this.prisma.companion
              .update({ where: { id }, data: { name: resolved.name } })
              .catch(() => {});
          }
        }
      }),
    ]);

    return { customers, companions };
  }

  async listSessions(
    query: { view?: string; status?: string; q?: string },
    user: AuthStaffPayload,
  ) {
    const targetStatuses: BookingStatus[] = [...STARTED_ACTIVE_STATUSES, ...ENDED_SESSION_STATUSES];
    const rows = await this.prisma.booking.findMany({
      where: { ...this.bookingScope(user), status: { in: targetStatuses } },
      include: bookingInclude,
      orderBy: [{ statusChangedAt: 'desc' }, { startTime: 'desc' }],
      take: 500,
    });

    const bookingIds = rows.map((b) => b.id);
    const [logs, resolvedIdentities] = await Promise.all([
      bookingIds.length > 0 && this.prisma.sessionAuditLog?.findMany
        ? this.prisma.sessionAuditLog.findMany({
            where: { bookingId: { in: bookingIds } },
            orderBy: [{ timestamp: 'asc' }, { id: 'asc' }],
          })
        : Promise.resolve([]),
      this.resolveParticipantIdentities(rows),
    ]);

    const logsByBooking = new Map<string, any[]>();
    for (const log of logs) {
      const list = logsByBooking.get(log.bookingId);
      if (list) list.push(log);
      else logsByBooking.set(log.bookingId, [log]);
    }

    const summarized: SessionSummaryDto[] = rows.map((booking) =>
      summarizeBookingSession(
        booking,
        logsByBooking.get(booking.id) ?? [],
        resolveParticipantSummary(
          booking.customerId,
          'CUSTOMER',
          booking.customer?.name,
          booking.customerId ? resolvedIdentities.customers.get(booking.customerId) : null,
        ),
        resolveParticipantSummary(
          booking.companionId,
          'COMPANION',
          booking.companion?.name,
          booking.companionId ? resolvedIdentities.companions.get(booking.companionId) : null,
        ),
      ),
    );

    const activeCount = summarized.filter((s) => s.viewGroup === 'ACTIVE').length;
    const endedCount = summarized.filter((s) => s.viewGroup === 'ENDED').length;
    const sosCount = summarized.filter((s) => s.viewGroup === 'ACTIVE' && s.sosTriggered).length;

    const view = (query.view || 'active').toLowerCase();
    const statusFilter = query.status?.trim().toUpperCase();
    const qLower = query.q?.trim().toLowerCase() || '';

    const items = summarized.filter((item) => {
      if (view === 'active' && item.viewGroup !== 'ACTIVE') return false;
      if (view === 'ended' && item.viewGroup !== 'ENDED') return false;
      if (statusFilter && statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (qLower) {
        const haystack = [
          item.customer.name,
          item.companion.name,
          item.customer.id,
          item.companion.id,
          item.sessionId,
          item.customerSessionId,
          item.companionSessionId,
          item.bookingId,
          item.bookingRef,
          item.service,
          item.venueName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(qLower)) return false;
      }
      return true;
    });

    return {
      data: {
        items,
        counts: {
          active: activeCount,
          ended: endedCount,
          sos: sosCount,
          total: summarized.length,
        },
        serverTime: new Date().toISOString(),
      },
      message: 'Sessions fetched',
    };
  }

  async getSessionDetails(idOrSessionId: string, user: AuthStaffPayload) {
    const cleanId = idOrSessionId?.trim();
    if (!cleanId) {
      throw new BadRequestException('Session or booking identifier is required');
    }

    let booking = await this.prisma.booking.findFirst({
      where: {
        ...this.bookingScope(user),
        OR: [{ id: cleanId }, { bookingRef: cleanId }],
      },
      include: bookingInclude,
    });

    if (!booking && this.prisma.sessionAuditLog?.findMany) {
      const candidateLogs = await this.prisma.sessionAuditLog
        .findMany({
          where: {
            booking: this.bookingScope(user),
            OR: [
              { details: { path: ['sessionId'], equals: cleanId } as any },
              { details: { path: ['companionSessionId'], equals: cleanId } as any },
              { details: { path: ['customerSessionId'], equals: cleanId } as any },
            ],
          },
          orderBy: { timestamp: 'desc' },
          take: 1,
        })
        .catch(() => []);
      if (candidateLogs[0]?.bookingId) {
        booking = await this.prisma.booking.findFirst({
          where: { id: candidateLogs[0].bookingId, ...this.bookingScope(user) },
          include: bookingInclude,
        });
      }
    }

    if (!booking) {
      throw new NotFoundException('Session not found');
    }

    const [logs, resolvedIdentities] = await Promise.all([
      this.prisma.sessionAuditLog?.findMany
        ? this.prisma.sessionAuditLog.findMany({
            where: { bookingId: booking.id },
            orderBy: [{ timestamp: 'asc' }, { id: 'asc' }],
          })
        : Promise.resolve([]),
      this.resolveParticipantIdentities([booking]),
    ]);

    const detail = summarizeBookingSession(
      booking,
      logs,
      resolveParticipantSummary(
        booking.customerId,
        'CUSTOMER',
        booking.customer?.name,
        booking.customerId ? resolvedIdentities.customers.get(booking.customerId) : null,
      ),
      resolveParticipantSummary(
        booking.companionId,
        'COMPANION',
        booking.companion?.name,
        booking.companionId ? resolvedIdentities.companions.get(booking.companionId) : null,
      ),
      { includeTimeline: true },
    );

    return { data: detail, message: 'Session details fetched' };
  }

  async endSessionByAdmin(idOrBookingRef: string, reason: string, user: AuthStaffPayload) {
    const cleanReason = reason?.trim();
    if (!cleanReason) {
      throw new BadRequestException('A reason is required to end a session.');
    }

    const booking = await this.prisma.booking.findFirst({
      where: {
        OR: [{ id: idOrBookingRef }, { bookingRef: idOrBookingRef }],
        ...this.bookingScope(user),
      },
    });
    if (!booking) throw new NotFoundException('Session not found');

    if (ENDED_SESSION_STATUSES.includes(booking.status)) {
      throw new ConflictException('Session has already ended.');
    }
    if (!STARTED_ACTIVE_STATUSES.includes(booking.status)) {
      throw new BadRequestException('Only active started sessions can be ended by Admin.');
    }

    const endedAt = new Date();
    const updated = await this.prisma.$transaction(
      async (tx) => {
        const claim = await tx.booking.updateMany({
          where: { id: booking.id, status: { in: STARTED_ACTIVE_STATUSES } },
          data: {
            status: BookingStatus.COMPLETED,
            statusChangedAt: endedAt,
            adminCancelNote: cleanReason,
          },
        });
        if (claim.count !== 1) {
          throw new ConflictException('Session state changed concurrently; refresh and retry.');
        }

        await tx.sessionAuditLog.create({
          data: {
            bookingId: booking.id,
            eventType: 'ADMIN_ENDED_SESSION',
            actorId: user.sub,
            actorType: 'ADMIN',
            details: {
              endedByActorType: 'ADMIN',
              endedByActorId: user.sub,
              actualEnd: endedAt.toISOString(),
              cancelReason: cleanReason,
              adminStatus: BookingStatus.COMPLETED,
              eventTimestamp: endedAt.toISOString(),
            },
          },
        });
        await tx.sessionAuditLog.create({
          data: {
            bookingId: booking.id,
            eventType: 'LIVE_LOCATION_STOPPED',
            actorId: user.sub,
            actorType: 'ADMIN',
            details: {
              consentGranted: false,
              reason: 'admin_ended_session',
              stoppedAt: endedAt.toISOString(),
            },
          },
        });
        return tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    void this.sessionsRealtime?.publishSessionEvent({
      type: 'session.ended',
      bookingId: updated.id,
      status: updated.status,
      cityId: updated.cityId,
      updatedAt: endedAt.toISOString(),
      actorType: 'ADMIN',
      source: 'admin-end-session',
    });

    return this.getSessionDetails(updated.id, user);
  }

  async flagLiveSession(bookingId: string, user: AuthStaffPayload) {
    const booking = await this.prisma.booking.findFirst({
      where: { OR: [{ id: bookingId }, { bookingRef: bookingId }], ...this.bookingScope(user) },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    const data = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: { sosTriggered: true },
      });
      await tx.sessionAuditLog.create({
        data: {
          bookingId: booking.id,
          eventType: 'ADMIN_SAFETY_CHECK',
          actorId: user.sub,
          actorType: 'ADMIN',
          details: { triggeredAt: new Date().toISOString() },
        },
      });
      return updated;
    });
    void this.sessionsRealtime?.publishSessionEvent({
      type: 'session.updated',
      bookingId: data.id,
      status: data.status,
      cityId: data.cityId,
      updatedAt: new Date().toISOString(),
      actorType: 'ADMIN',
      source: 'admin-safety-check',
    });
    return { data, message: 'Safety check recorded' };
  }

  async resolveLiveSessionSos(bookingId: string, user: AuthStaffPayload) {
    const booking = await this.prisma.booking.findFirst({
      where: { OR: [{ id: bookingId }, { bookingRef: bookingId }], ...this.bookingScope(user) },
    });
    if (!booking) throw new NotFoundException('Booking not found');
    const data = await this.prisma.$transaction(
      async (tx) => {
        const updated = await tx.booking.update({
          where: { id: booking.id },
          data: { sosTriggered: false },
        });
        await tx.sOSAlert.updateMany({
          where: {
            bookingId: booking.id,
            status: {
              in: [
                SOSStatus.TRIGGERED,
                SOSStatus.ACKNOWLEDGED,
                SOSStatus.INVESTIGATING,
                SOSStatus.ESCALATED_AUTHORITIES,
              ],
            },
          },
          data: {
            status: SOSStatus.RESOLVED_FALSE_ALARM,
            resolvedById: user.sub,
            resolvedAt: new Date(),
            resolvedNote: 'Resolved from live sessions dashboard',
          },
        });
        await tx.sessionAuditLog.create({
          data: {
            bookingId: booking.id,
            eventType: 'ADMIN_RESOLVED_SOS',
            actorId: user.sub,
            actorType: 'ADMIN',
            details: { resolvedAt: new Date().toISOString() },
          },
        });
        return updated;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    void this.sessionsRealtime?.publishSessionEvent({
      type: 'session.updated',
      bookingId: data.id,
      status: data.status,
      cityId: data.cityId,
      updatedAt: new Date().toISOString(),
      actorType: 'ADMIN',
      source: 'admin-resolve-sos',
    });
    return { data, message: 'SOS alert resolved' };
  }

  async listSessionAudit(
    query: { sessionId?: string; dateFrom?: string; dateTo?: string },
    user: AuthStaffPayload,
  ) {
    const where: Prisma.SessionAuditLogWhereInput = {
      booking: this.bookingScope(user),
      ...(query.sessionId
        ? {
            booking: {
              ...this.bookingScope(user),
              OR: [{ id: query.sessionId }, { bookingRef: query.sessionId }],
            },
          }
        : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            timestamp: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
            },
          }
        : {}),
    };
    const data = await this.prisma.sessionAuditLog.findMany({
      where,
      include: { booking: { select: { id: true, bookingRef: true } } },
      orderBy: { timestamp: 'desc' },
      take: 500,
    });
    return { data, message: 'Session audit logs fetched' };
  }

  async listDisputes(user: AuthStaffPayload) {
    const data = await this.prisma.bookingDispute.findMany({
      where: { booking: this.bookingScope(user) },
      include: {
        booking: {
          include: {
            customer: { select: { id: true, name: true } },
            companion: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    return { data, message: 'Booking disputes fetched' };
  }

  private async writableDispute(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    user: AuthStaffPayload,
  ) {
    const existing = await tx.bookingDispute.findFirst({
      where: { id, booking: this.bookingScope(user) },
      include: { booking: { select: { bookingAmount: true } } },
    });
    if (!existing) throw new NotFoundException('Booking dispute not found');
    if (existing.version !== version)
      throw new ConflictException('Dispute changed; reload before updating');
    if (!['OPEN', 'INVESTIGATING', 'ESCALATED'].includes(existing.workflowStatus)) {
      throw new ConflictException(
        'This dispute is closed or has a refund awaiting finance processing',
      );
    }
    return existing;
  }

  async updateDisputeStatus(id: string, dto: UpdateDisputeStatusDto, user: AuthStaffPayload) {
    const data = await this.prisma.$transaction(
      async (tx) => {
        const existing = await this.writableDispute(tx, id, dto.version, user);
        let refundId: string | undefined;
        if (dto.status === 'REFUND_PENDING') {
          if (!existing.refundAmount?.gt(0) || existing.overridePercent === null) {
            throw new BadRequestException(
              'Set and review a positive refund amount before requesting a refund',
            );
          }
          const otherRefund = await tx.refund.findFirst({
            where: {
              bookingId: existing.bookingId,
              status: { in: ['REQUESTED', 'APPROVED', 'PROCESSED'] },
            },
          });
          if (otherRefund)
            throw new ConflictException(
              'A refund already exists for this booking; review it in Finance',
            );
          const refund = await tx.refund.create({
            data: {
              bookingId: existing.bookingId,
              requestedById: user.sub,
              requestedByType: 'STAFF',
              amount: existing.refundAmount,
              reason: existing.overrideReason ?? existing.description,
            },
          });
          refundId = refund.id;
        }
        if (dto.status === 'RESOLVED_NO_REFUND' && !dto.note?.trim()) {
          throw new BadRequestException('A resolution note is required');
        }
        const claim = await tx.bookingDispute.updateMany({
          where: { id, version: dto.version, booking: this.bookingScope(user) },
          data: {
            workflowStatus: dto.status,
            status:
              dto.status === 'RESOLVED_NO_REFUND' ? RefundStatus.REJECTED : RefundStatus.APPROVED,
            version: { increment: 1 },
            refundId,
            ...(dto.note !== undefined ? { resolutionNote: dto.note.trim() } : {}),
            ...(dto.status === 'RESOLVED_NO_REFUND'
              ? { resolvedAt: new Date(), resolvedBy: user.sub }
              : {}),
          },
        });
        if (claim.count !== 1)
          throw new ConflictException('Dispute changed; reload before updating');
        return tx.bookingDispute.findUnique({ where: { id } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return {
      data,
      message:
        dto.status === 'REFUND_PENDING'
          ? 'Refund requested for finance review'
          : 'Booking dispute updated',
    };
  }

  async overrideDisputePenalty(id: string, dto: OverrideDisputeRefundDto, user: AuthStaffPayload) {
    const data = await this.prisma.$transaction(
      async (tx) => {
        const existing = await this.writableDispute(tx, id, dto.version, user);
        const refundAmount = existing.booking.bookingAmount
          .mul(dto.percent)
          .div(100)
          .toDecimalPlaces(2);
        const claim = await tx.bookingDispute.updateMany({
          where: { id, version: dto.version, booking: this.bookingScope(user) },
          data: {
            refundAmount,
            overridePercent: dto.percent,
            overrideReason: dto.reason.trim(),
            version: { increment: 1 },
          },
        });
        if (claim.count !== 1)
          throw new ConflictException('Dispute changed; reload before updating');
        return tx.bookingDispute.findUnique({ where: { id } });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return { data, message: 'Dispute refund amount updated' };
  }

  /**
   * Privacy retention helper: purges raw LIVE_LOCATION_PING coordinates older than retentionDays
   * while preserving terminal, SOS, dispute, and financial records.
   */
  async pruneExpiredLocationPings(
    retentionDays = 30,
  ): Promise<{ deletedCount: number; cutoff: string }> {
    const safeDays = Math.min(Math.max(Math.floor(retentionDays || 30), 1), 365);
    const cutoffDate = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);
    const res = await this.prisma.sessionAuditLog.deleteMany({
      where: {
        eventType: 'LIVE_LOCATION_PING',
        timestamp: { lt: cutoffDate },
      },
    });
    return { deletedCount: res.count, cutoff: cutoffDate.toISOString() };
  }
}
