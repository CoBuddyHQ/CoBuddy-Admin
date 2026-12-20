import { ConflictException } from '@nestjs/common';
import { AppealStatus } from '@prisma/client';
import { InternalSyncService } from '../internal-sync/internal-sync.service';
import { ModerationService } from './moderation.service';

describe('Admin Appeal Ingestion & Approval S2S Sync', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.restoreAllMocks();
  });

  it('persists appeals on UserBanAppeal and blocks duplicate pending submissions', async () => {
    const appeals: any[] = [];
    const prisma: any = {
      userBan: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'ban-1',
          userId: 'cust-1',
          userType: 'CUSTOMER',
          reason: 'Policy review',
          liftedAt: null,
        }),
        create: jest.fn(),
      },
      userBanAppeal: {
        findFirst: jest.fn(
          async () => appeals.find((a) => ['OPEN', 'REVIEWING'].includes(a.status)) || null,
        ),
        create: jest.fn(async ({ data }: any) => {
          const created = {
            id: '12345678-aaaa-bbbb-cccc-111111111111',
            ...data,
            createdAt: new Date('2026-12-13T10:00:00Z'),
          };
          appeals.push(created);
          return created;
        }),
      },
    };

    const service = new InternalSyncService(prisma);
    const first = await service.submitBanAppeal({
      userId: 'cust-1',
      userType: 'CUSTOMER',
      reason: 'Please review my account activity.',
    });

    expect(first).toMatchObject({
      success: true,
      referenceCode: 'APP-12345678',
      status: 'OPEN',
    });

    await expect(
      service.submitBanAppeal({
        userId: 'cust-1',
        userType: 'CUSTOMER',
        reason: 'Submitting duplicate request.',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not manufacture a restriction for an unknown applicant', async () => {
    const create = jest.fn();
    const service = new InternalSyncService({
      userBan: { findFirst: async () => null, create },
      customer: { findUnique: async () => null },
    } as any);
    await expect(
      service.submitBanAppeal({
        userId: 'missing',
        userType: 'CUSTOMER',
        reason: 'Request review',
      }),
    ).rejects.toThrow('Account not synchronized');
    expect(create).not.toHaveBeenCalled();
  });
  it('notifies Customer Backend when an appeal is APPROVED', async () => {
    process.env.INTERNAL_SERVICE_SECRET = 'test-secret';
    process.env.CUSTOMER_API_URL = 'https://cust-api.example.test';

    const tx = {
      userBanAppeal: {
        update: jest.fn().mockResolvedValue({ id: 'app-1', banId: 'ban-1', status: 'APPROVED' }),
      },
      userBan: {
        findFirst: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({ id: 'ban-1' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'ban-1',
          userId: 'cust-1',
          userType: 'CUSTOMER',
        }),
      },
      customer: { update: jest.fn().mockResolvedValue({ id: 'cust-1' }) },
      companion: { update: jest.fn() },
    };

    const prisma: any = {
      userBanAppeal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'app-1', banId: 'ban-1', status: 'OPEN' }),
      },
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };

    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    } as Response);

    const mod = new ModerationService(prisma);
    const res = await mod.updateAppealStatus(
      'app-1',
      { status: AppealStatus.APPROVED, reviewNote: 'Verified identity' },
      { sub: 'admin-1', name: 'Lead Moderator', roles: ['SUPER_ADMIN'], cityScopeIds: [] } as any,
    );

    expect(res.meta.downstreamSynced).toBe(true);
    expect(res.data.status).toBe('APPROVED');
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://cust-api.example.test/api/v1/internal/bookings/customers/cust-1/ban',
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"isBanned":false'),
      }),
    );
    tx.userBan.findFirst.mockResolvedValueOnce({ id: 'another' } as never);
    await expect(
      mod.updateAppealStatus('app-1', { status: AppealStatus.APPROVED, reviewNote: 'reviewed' }, {
        sub: 'admin-1',
        roles: ['SUPER_ADMIN'],
      } as any),
    ).rejects.toThrow('Another active ban');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
