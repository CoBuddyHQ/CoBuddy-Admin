import { BookingStatus } from '@prisma/client';
import { ConflictException } from '@nestjs/common';
import { InternalSyncService } from '../internal-sync/internal-sync.service';
import { SessionsRealtimeService } from '../internal-sync/sessions-realtime.service';
import { OperationsApiService } from './operations-api.service';
import { summarizeBookingSession, resolveParticipantSummary } from './session-view.util';

describe('Admin Sessions End-to-End Behaviour', () => {
  const originalEnv = { ...process.env };
  const adminUser = {
    sub: 'admin-1',
    employeeId: 'EMP-1',
    name: 'Ops Admin',
    email: 'ops@example.test',
    roles: ['SUPER_ADMIN'] as any,
    cityScopeIds: [],
  };

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...originalEnv };
  });

  it('excludes pre-start confirmed bookings from Active Sessions while keeping live-map bookings intact', async () => {
    const prisma: any = {
      booking: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      sessionAuditLog: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new OperationsApiService(prisma);

    await service.listBookings(
      [BookingStatus.ARRIVING, BookingStatus.IN_PROGRESS, BookingStatus.EXTENDED],
      adminUser,
    );

    const firstWhere = prisma.booking.findMany.mock.calls[0][0].where;
    expect(firstWhere.status.in).toEqual([
      BookingStatus.ARRIVING,
      BookingStatus.IN_PROGRESS,
      BookingStatus.EXTENDED,
    ]);

    await service.listSessions({ view: 'active' }, adminUser);
    const sessionWhere = prisma.booking.findMany.mock.calls[1][0].where;
    expect(sessionWhere.status.in).not.toContain(BookingStatus.ARRIVING);
    expect(sessionWhere.status.in).toContain(BookingStatus.IN_PROGRESS);
    expect(sessionWhere.status.in).toContain(BookingStatus.COMPLETED);
  });

  it('resolves participant names by stored ID and accountType and uses safe fallbacks without guessing', async () => {
    process.env.CUSTOMER_API_URL = 'https://customer.example.test';
    process.env.COMPANION_API_URL = 'https://companion.example.test';
    process.env.INTERNAL_SERVICE_SECRET = 'internal-secret';
    process.env.ALLOW_UPSTREAM_IDENTITY_IN_TEST = '1';

    const fetchSpy = jest.spyOn(global, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/customers/cust-1/identity')) {
        return {
          ok: true,
          json: async () => ({
            id: 'cust-1',
            name: 'Shlok Verma',
            accountType: 'CUSTOMER',
            found: true,
            deleted: false,
          }),
        } as Response;
      }
      if (url.includes('/companions/comp-1/identity')) {
        return {
          ok: true,
          json: async () => ({
            id: 'comp-1',
            name: 'Shyam',
            accountType: 'COMPANION',
            found: true,
            deleted: false,
          }),
        } as Response;
      }
      return { ok: false, status: 404 } as Response;
    });

    const bookingRow = {
      id: 'booking-1',
      bookingRef: 'BK-2026-1001',
      customerId: 'cust-1',
      companionId: 'comp-1',
      customer: {
        id: 'cust-1',
        name: 'Old Customer Name',
        phone: '+919999999999',
        email: 'hidden@example.com',
      },
      companion: {
        id: 'comp-1',
        name: 'Shyam Gupta (Stale)',
        phone: '+918888888888',
        email: 'c@example.com',
      },
      activityLabel: 'Coffee Meetup',
      venue: { name: 'Blue Tokai' },
      venueSnapshot: { name: 'Blue Tokai', city: 'Mumbai' },
      status: BookingStatus.IN_PROGRESS,
      sosTriggered: false,
      startTime: new Date('2026-12-12T12:00:00.000Z'),
      endTime: new Date('2026-12-12T13:00:00.000Z'),
      durationMins: 60,
      statusChangedAt: new Date('2026-12-12T12:28:02.418Z'),
      updatedAt: new Date('2026-12-12T12:28:02.418Z'),
    };

    const prisma: any = {
      booking: { findMany: jest.fn().mockResolvedValue([bookingRow]) },
      customer: { update: jest.fn().mockResolvedValue({}) },
      companion: { update: jest.fn().mockResolvedValue({}) },
      sessionAuditLog: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'log-1',
            bookingId: 'booking-1',
            eventType: 'S2S_SYNC_IN_PROGRESS',
            actorType: 'CUSTOMER',
            actorId: 'cust-1',
            timestamp: new Date('2026-12-12T12:28:02.418Z'),
            details: {
              sessionId: 'sess-comp-1',
              customerSessionId: 'sess-cust-1',
              companionSessionId: 'sess-comp-1',
              actualStart: '2026-12-12T12:28:02.418Z',
            },
          },
        ]),
      },
    };

    const service = new OperationsApiService(prisma);
    const res = await service.listSessions({ view: 'active' }, adminUser);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(res.data.items).toHaveLength(1);
    const item = res.data.items[0];
    expect(item.customer.name).toBe('Shlok Verma');
    expect(item.companion.name).toBe('Shyam');
    expect(item.sessionId).toBe('sess-comp-1');
    expect(item.bookingRef).toBe('BK-2026-1001');
    expect((item as any).phone).toBeUndefined();
    expect((item.customer as any).phone).toBeUndefined();
    expect((item.companion as any).email).toBeUndefined();
    expect((item as any).liveLocation).toBeUndefined();

    const deletedSummary = resolveParticipantSummary('cust-del', 'CUSTOMER', 'Deleted User', {
      id: 'cust-del',
      name: 'Former User',
      accountType: 'CUSTOMER',
      found: true,
      deleted: true,
    });
    expect(deletedSummary.resolutionStatus).toBe('DELETED');
    expect(deletedSummary.name).toContain('Deleted profile');

    const unavailableSummary = resolveParticipantSummary('cust-missing', 'COMPANION', null, {
      id: 'cust-missing',
      name: null,
      accountType: 'COMPANION',
      found: false,
      deleted: false,
    });
    expect(unavailableSummary.resolutionStatus).toBe('UNAVAILABLE');
    expect(unavailableSummary.name).toBe('Companion profile unavailable');
  });

  it('reports endedBy only when an authorized audit log confirms the actor and falls back to Not recorded otherwise', () => {
    const baseBooking = {
      id: 'booking-legacy',
      bookingRef: 'BK-LEGACY-1',
      customerId: 'cust-1',
      companionId: 'comp-1',
      activityLabel: 'Dining',
      venueSnapshot: { name: 'Cafe' },
      status: BookingStatus.COMPLETED,
      sosTriggered: false,
      startTime: new Date('2026-12-12T10:00:00.000Z'),
      endTime: new Date('2026-12-12T11:00:00.000Z'),
      durationMins: 60,
      statusChangedAt: new Date('2026-12-12T10:50:00.000Z'),
      updatedAt: new Date('2026-12-12T10:50:00.000Z'),
    };
    const customer = resolveParticipantSummary('cust-1', 'CUSTOMER', 'Rohan', null);
    const companion = resolveParticipantSummary('comp-1', 'COMPANION', 'Meera', null);

    // Legacy unattributed MOBILE_APP sync must NEVER guess Customer vs Companion
    const legacy = summarizeBookingSession(
      baseBooking,
      [
        {
          id: 'log-legacy',
          eventType: 'S2S_SYNC_COMPLETED',
          actorType: 'MOBILE_APP',
          actorId: 'cust-1',
          timestamp: new Date('2026-12-12T10:50:00.000Z'),
          details: {},
        },
      ],
      customer,
      companion,
    );
    expect(legacy.endedBy.actorLabel).toBe('Not recorded');
    expect(legacy.endedBy.actorType).toBeNull();

    // Authorized COMPANION end must attribute Companion explicitly
    const companionEnded = summarizeBookingSession(
      baseBooking,
      [
        {
          id: 'log-comp',
          eventType: 'S2S_SYNC_COMPLETED',
          actorType: 'COMPANION',
          actorId: 'comp-1',
          timestamp: new Date('2026-12-12T10:50:00.000Z'),
          details: { endedByActorType: 'COMPANION', endedByActorId: 'comp-1' },
        },
      ],
      customer,
      companion,
    );
    expect(companionEnded.endedBy.actorLabel).toBe('Companion');
    expect(companionEnded.endedBy.actorId).toBe('comp-1');
  });

  it('deduplicates repeated events, drops stale out-of-order syncs, prevents ended sessions from reverting, and emits realtime SSE events', async () => {
    const realtime = new SessionsRealtimeService();
    const received: string[] = [];
    const unsubscribe = realtime.subscribe((evt) =>
      received.push(`${evt.type}:${evt.bookingId}:${evt.status}`),
    );

    const state = {
      booking: {
        id: 'booking-sync-1',
        bookingRef: 'BK-SYNC-1',
        customerId: 'cust-1',
        companionId: 'comp-1',
        cityId: 'city-1',
        status: BookingStatus.IN_PROGRESS,
        statusChangedAt: new Date('2026-12-12T12:10:00.000Z'),
        updatedAt: new Date('2026-12-12T12:10:00.000Z'),
        customer: { id: 'cust-1', name: 'Old Customer' },
        companion: { id: 'comp-1', name: 'Old Companion' },
      },
      auditLogs: [] as any[],
    };

    const prisma: any = {
      city: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'city-1', name: { en: 'Mumbai' }, code: 'BOM', isActive: true },
          ]),
      },
      customer: {
        upsert: jest.fn().mockResolvedValue({ id: 'cust-1', name: 'Aarav Updated' }),
        findUnique: jest.fn().mockResolvedValue({ id: 'cust-1', name: 'Old Customer' }),
        update: jest.fn().mockResolvedValue({ id: 'cust-1', name: 'Aarav Updated' }),
      },
      companion: {
        upsert: jest.fn().mockResolvedValue({ id: 'comp-1', name: 'Riya Updated' }),
        findUnique: jest.fn().mockResolvedValue({ id: 'comp-1', name: 'Old Companion' }),
        update: jest.fn().mockResolvedValue({ id: 'comp-1', name: 'Riya Updated' }),
      },
      booking: {
        findUnique: jest.fn().mockImplementation(async () => ({ ...state.booking })),
        findFirst: jest.fn().mockImplementation(async () => ({ ...state.booking })),
        update: jest.fn().mockImplementation(async (args: any) => {
          state.booking = {
            ...state.booking,
            ...args.data,
          };
          return { ...state.booking };
        }),
        upsert: jest.fn().mockImplementation(async (args: any) => {
          state.booking = {
            ...state.booking,
            ...args.update,
          };
          return { ...state.booking };
        }),
      },
      sessionAuditLog: {
        findMany: jest.fn().mockImplementation(async () => [...state.auditLogs].reverse()),
        create: jest.fn().mockImplementation(async (args: any) => {
          state.auditLogs.push({
            id: `audit-${state.auditLogs.length + 1}`,
            timestamp: new Date(),
            ...args.data,
          });
          return args.data;
        }),
      },
      appConfig: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      transaction: { findFirst: jest.fn().mockResolvedValue(null) },
    };

    const syncService = new InternalSyncService(prisma, realtime);

    // 1. Companion completes session at 12:30 -> transitions to COMPLETED and emits session.ended
    const completedRes = await syncService.syncBooking({
      bookingId: 'booking-sync-1',
      bookingRef: 'BK-SYNC-1',
      status: 'completed',
      customerId: 'cust-1',
      customerName: 'Aarav Updated',
      companionId: 'comp-1',
      companionName: 'Riya Updated',
      companionSessionId: 'sess-comp-99',
      cityName: 'Mumbai',
      startTime: '2026-12-12T12:00:00.000Z',
      endTime: '2026-12-12T13:00:00.000Z',
      durationMins: 60,
      bookingAmount: 1000,
      eventTimestamp: '2026-12-12T12:30:00.000Z',
      endedAt: '2026-12-12T12:30:00.000Z',
      actorType: 'COMPANION',
      actorId: 'comp-1',
      endedByActorType: 'COMPANION',
      endedByActorId: 'comp-1',
      eventId: 'evt-complete-1',
    });
    expect(completedRes.status).toBe(BookingStatus.COMPLETED);
    expect(prisma.customer.update).toHaveBeenCalled();
    expect(prisma.companion.update).toHaveBeenCalled();
    expect(received).toContain('session.ended:booking-sync-1:COMPLETED');

    // 2. Duplicate eventId must be deduplicated cleanly
    const dupRes = await syncService.syncBooking({
      bookingId: 'booking-sync-1',
      status: 'completed',
      customerId: 'cust-1',
      companionId: 'comp-1',
      eventTimestamp: '2026-12-12T12:30:00.000Z',
      eventId: 'evt-complete-1',
    });
    expect((dupRes as any).duplicate).toBe(true);
    expect(received).toHaveLength(1);

    // 3. Delayed IN_PROGRESS arrival (even with later timestamp or earlier timestamp) cannot un-end COMPLETED session
    const delayedRes = await syncService.syncBooking({
      bookingId: 'booking-sync-1',
      status: 'in_progress',
      customerId: 'cust-1',
      companionId: 'comp-1',
      eventTimestamp: '2026-12-12T12:25:00.000Z',
      eventId: 'evt-stale-active',
    });
    expect(delayedRes.status).toBe(BookingStatus.COMPLETED);
    expect(received).toHaveLength(1);

    unsubscribe();
  });

  it('allows Admin force-end with explicit ADMIN audit attribution and rejects ending an already-ended session', async () => {
    const realtime = new SessionsRealtimeService();
    const bookingRecord: any = {
      id: 'booking-admin-end',
      bookingRef: 'BK-AE-1',
      customerId: 'cust-1',
      companionId: 'comp-1',
      cityId: 'city-1',
      status: BookingStatus.IN_PROGRESS,
      statusChangedAt: new Date('2026-12-12T12:00:00.000Z'),
      updatedAt: new Date('2026-12-12T12:00:00.000Z'),
      startTime: new Date('2026-12-12T12:00:00.000Z'),
      endTime: new Date('2026-12-12T13:00:00.000Z'),
      durationMins: 60,
      customer: { id: 'cust-1', name: 'Aarav' },
      companion: { id: 'comp-1', name: 'Riya' },
      venue: { name: 'Park' },
      venueSnapshot: { name: 'Park', city: 'Mumbai' },
      sosTriggered: false,
      adminCancelNote: null,
    };
    const logs: any[] = [];

    const tx = {
      booking: {
        updateMany: jest.fn().mockImplementation(async () => {
          bookingRecord.status = BookingStatus.COMPLETED;
          bookingRecord.adminCancelNote = 'Safety stop';
          return { count: 1 };
        }),
        findUniqueOrThrow: jest.fn().mockImplementation(async () => ({ ...bookingRecord })),
      },
      sessionAuditLog: {
        create: jest.fn().mockImplementation(async ({ data }: any) => {
          logs.push({ id: `log-${logs.length + 1}`, timestamp: new Date(), ...data });
          return data;
        }),
      },
    };

    const prisma: any = {
      booking: {
        findFirst: jest.fn().mockImplementation(async () => ({ ...bookingRecord })),
      },
      sessionAuditLog: {
        findMany: jest.fn().mockImplementation(async () => logs),
      },
      $transaction: jest.fn((cb: (t: typeof tx) => unknown) => cb(tx)),
    };

    const service = new OperationsApiService(prisma, realtime);
    const result = await service.endSessionByAdmin('booking-admin-end', 'Safety stop', {
      ...adminUser,
      sub: 'admin-ops-1',
    });

    expect(result.data.status).toBe(BookingStatus.COMPLETED);
    expect(result.data.endedBy.actorLabel).toBe('Admin');
    expect(result.data.endedBy.actorId).toBe('admin-ops-1');
    expect(result.data.endedBy.reason).toBe('Safety stop');

    await expect(
      service.endSessionByAdmin('booking-admin-end', 'Second attempt', {
        ...adminUser,
        sub: 'admin-ops-1',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
