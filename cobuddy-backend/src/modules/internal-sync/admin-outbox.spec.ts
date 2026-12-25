import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { AdminOutboxService } from './admin-outbox.service';
import { SyncCustomerDto } from './dto/sync-customer.dto';
import { SyncCompanionDto } from './dto/sync-companion.dto';
import { computeEffectivePresence, PRESENCE_STALE_MS } from '../companions/companions.service';

describe('AdminOutboxService & strict sync DTOs', () => {
  const prevSecret = process.env.INTERNAL_SERVICE_SECRET;

  afterEach(() => {
    jest.restoreAllMocks();
    if (prevSecret === undefined) delete process.env.INTERNAL_SERVICE_SECRET;
    else process.env.INTERNAL_SERVICE_SECRET = prevSecret;
  });

  function makePrisma(row: any) {
    const state = { ...row };
    return {
      state,
      adminSyncOutbox: {
        create: jest.fn(async ({ data }: any) => {
          Object.assign(state, data, { id: 'outbox-1', createdAt: new Date() });
          return { id: 'outbox-1' };
        }),
        findUnique: jest.fn(async () => ({ ...state })),
        update: jest.fn(async ({ data }: any) => {
          Object.assign(state, data);
          return { ...state };
        }),
      },
    };
  }

  it('blocks dispatch without INTERNAL_SERVICE_SECRET and never uses a fallback secret', async () => {
    delete process.env.INTERNAL_SERVICE_SECRET;
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const prisma = makePrisma({
      id: 'outbox-1',
      eventType: 'COMPANION_STATUS_UPDATE',
      targetService: 'companion-backend',
      targetUrl: 'https://companion.test/api/v1/internal/companions/c1/ban',
      payload: { isBanned: true },
      idempotencyKey: 'idem-1',
      status: 'PENDING',
      attempts: 0,
      createdAt: new Date(),
    });
    const service = new AdminOutboxService(prisma as any);
    const result = await service.dispatchById('outbox-1');
    expect(result.syncStatus).toBe('BLOCKED');
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(prisma.state.status).toBe('BLOCKED');
  });

  it('marks FAILED on HTTP 403 / 503 and timeout instead of silently logging success', async () => {
    process.env.INTERNAL_SERVICE_SECRET = 'valid-test-secret';
    const baseRow = {
      id: 'outbox-1',
      eventType: 'COMPANION_STATUS_UPDATE',
      targetService: 'companion-backend',
      targetUrl: 'https://companion.test/api/v1/internal/companions/c1/ban',
      payload: { isBanned: true },
      idempotencyKey: 'idem-1',
      status: 'PENDING',
      attempts: 0,
      createdAt: new Date(),
    };

    for (const status of [403, 503]) {
      const prisma = makePrisma(baseRow);
      jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status }));
      const res = await new AdminOutboxService(prisma as any).dispatchById('outbox-1');
      expect(res.syncStatus).toBe('FAILED');
      expect(res.httpStatus).toBe(status);
      expect(prisma.state.status).toBe('FAILED');
      expect(prisma.state.lastHttpStatus).toBe(status);
    }

    const prismaTimeout = makePrisma(baseRow);
    const timeoutErr = new Error('timed out');
    timeoutErr.name = 'TimeoutError';
    jest.spyOn(globalThis, 'fetch').mockRejectedValueOnce(timeoutErr);
    const resTimeout = await new AdminOutboxService(prismaTimeout as any).dispatchById('outbox-1');
    expect(resTimeout.syncStatus).toBe('FAILED');
    expect(resTimeout.syncError).toMatch(/timed out/i);
  });

  it('marks SYNCED on 2xx and ignores duplicate retry on already synced row', async () => {
    process.env.INTERNAL_SERVICE_SECRET = 'valid-test-secret';
    const prisma = makePrisma({
      id: 'outbox-1',
      eventType: 'CUSTOMER_STATUS_UPDATE',
      targetService: 'customer-backend',
      targetUrl: 'https://customer.test/api/v1/internal/bookings/customers/u1/ban',
      payload: { isBanned: true },
      idempotencyKey: 'idem-sync-1',
      status: 'PENDING',
      attempts: 0,
      createdAt: new Date(),
    });
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const service = new AdminOutboxService(prisma as any);
    const first = await service.dispatchById('outbox-1');
    expect(first.syncStatus).toBe('SYNCED');
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const second = await service.dispatchById('outbox-1');
    expect(second.syncStatus).toBe('SYNCED');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('derives accurate companion effectivePresence using the 30-minute staleness threshold', () => {
    const now = Date.now();
    expect(
      computeEffectivePresence(
        { isOnline: true, isAvailable: true, presenceUpdatedAt: new Date(now - 5 * 60_000) },
        now,
      ).effectivePresence,
    ).toBe('AVAILABLE');
    expect(
      computeEffectivePresence(
        { isOnline: true, isAvailable: false, presenceUpdatedAt: new Date(now - 5 * 60_000) },
        now,
      ).effectivePresence,
    ).toBe('ONLINE_UNAVAILABLE');
    expect(
      computeEffectivePresence(
        {
          isOnline: true,
          isAvailable: true,
          presenceUpdatedAt: new Date(now - PRESENCE_STALE_MS - 60_000),
        },
        now,
      ).effectivePresence,
    ).toBe('STALE');
    expect(
      computeEffectivePresence(
        { isOnline: false, isAvailable: false, presenceUpdatedAt: new Date(now - 60_000) },
        now,
      ).effectivePresence,
    ).toBe('OFFLINE');
    expect(computeEffectivePresence({}, now).effectivePresence).toBe('UNKNOWN');
  });

  it('validates SyncCustomerDto and SyncCompanionDto allowlists strictly', async () => {
    const validCust = plainToInstance(SyncCustomerDto, {
      id: 'cust-1',
      name: 'QA User',
      phone: '+919999999999',
      email: 'qa@example.com',
      kycStatus: 'verified',
    });
    expect(await validate(validCust)).toHaveLength(0);

    const badCust = plainToInstance(SyncCustomerDto, {
      id: '',
      phone: '',
      kycStatus: 'forged_admin_override',
    });
    expect((await validate(badCust)).length).toBeGreaterThanOrEqual(2);

    const validComp = plainToInstance(SyncCompanionDto, {
      id: 'comp-1',
      isOnline: true,
      isAvailable: false,
      presenceReason: 'heartbeat',
      lastActiveAt: new Date().toISOString(),
    });
    expect(await validate(validComp)).toHaveLength(0);

    const badComp = plainToInstance(SyncCompanionDto, {
      id: 'comp-1',
      isOnline: 'yes',
      lastActiveAt: 'not-a-timestamp',
      accountStatus: 'SUPER_ADMIN',
    });
    expect((await validate(badComp)).length).toBeGreaterThanOrEqual(3);
  });
});
