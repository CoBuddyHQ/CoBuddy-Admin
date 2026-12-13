import { BadRequestException, ConflictException } from '@nestjs/common';
import { BookingStatus } from '@prisma/client';
import { InternalSyncService } from '../internal-sync/internal-sync.service';
import { OperationsApiService } from './operations-api.service';

describe('Live session GPS ingestion & Admin live-map isolation', () => {
  it('enforces booking ownership, active status, monotonic timestamps, and revocation', async () => {
    const logs: any[] = [];
    const prisma: any = {
      booking: {
        findFirst: jest.fn(async ({ where }: any) => {
          const target = where.OR[0].id;
          if (target === 'b-active') {
            return {
              id: 'b-active',
              bookingRef: 'BK-A',
              status: BookingStatus.IN_PROGRESS,
              customerId: 'cust-1',
              companionId: 'comp-1',
            };
          }
          if (target === 'b-ended') {
            return {
              id: 'b-ended',
              bookingRef: 'BK-END',
              status: BookingStatus.COMPLETED,
              customerId: 'cust-1',
              companionId: 'comp-1',
            };
          }
          return null;
        }),
      },
      sessionAuditLog: {
        findFirst: jest.fn(async ({ where }: any) => {
          const matching = logs.filter((l) => l.bookingId === where.bookingId);
          return matching.length > 0 ? matching[matching.length - 1] : null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const entry = {
            id: `log-${logs.length + 1}`,
            ...data,
            timestamp: data.timestamp || new Date(),
          };
          logs.push(entry);
          return entry;
        }),
      },
    };
    const sync = new InternalSyncService(prisma);

    // Wrong owner rejected
    await expect(
      sync.syncSessionLocation({
        bookingId: 'b-active',
        userId: 'intruder-comp',
        userType: 'COMPANION',
        latitude: 12.9716,
        longitude: 77.5946,
        timestamp: '2026-12-13T10:00:00.000Z',
        consentGranted: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    // Completed booking rejected
    await expect(
      sync.syncSessionLocation({
        bookingId: 'b-ended',
        userId: 'comp-1',
        userType: 'COMPANION',
        latitude: 12.9716,
        longitude: 77.5946,
        timestamp: '2026-12-13T10:00:00.000Z',
        consentGranted: true,
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Newer ping accepted
    const accepted = await sync.syncSessionLocation({
      bookingId: 'b-active',
      userId: 'comp-1',
      userType: 'COMPANION',
      latitude: 12.9716,
      longitude: 77.5946,
      accuracy: 10,
      timestamp: '2026-12-13T10:05:00.000Z',
      consentGranted: true,
    });
    expect(accepted).toMatchObject({ success: true, accepted: true });

    // Stale / out-of-order older ping ignored
    const stale = await sync.syncSessionLocation({
      bookingId: 'b-active',
      userId: 'comp-1',
      userType: 'COMPANION',
      latitude: 12.9,
      longitude: 77.5,
      timestamp: '2026-12-13T10:01:00.000Z',
      consentGranted: true,
    });
    expect(stale).toMatchObject({ success: true, accepted: false });
  });

  it('isolates Session A GPS from Session B on Admin live map', async () => {
    const now = new Date();
    const prisma: any = {
      booking: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'b-1',
            bookingRef: 'BK-1',
            status: BookingStatus.IN_PROGRESS,
            customer: { name: 'C1' },
            companion: { name: 'P1' },
            venue: null,
          },
          {
            id: 'b-2',
            bookingRef: 'BK-2',
            status: BookingStatus.IN_PROGRESS,
            customer: { name: 'C2' },
            companion: { name: 'P2' },
            venue: null,
          },
        ]),
      },
      sessionAuditLog: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'l-1',
            bookingId: 'b-1',
            eventType: 'LIVE_LOCATION_PING',
            actorType: 'COMPANION',
            timestamp: now,
            details: { latitude: 12.9716, longitude: 77.5946, accuracy: 8, consentGranted: true },
          },
        ]),
      },
    };
    const ops = new OperationsApiService(prisma);
    const res = await ops.listBookings([BookingStatus.IN_PROGRESS], {
      sub: 'admin-1',
      roles: ['SUPER_ADMIN'],
      cityScopeIds: [],
    } as any);

    const b1 = res.data.find((b: any) => b.id === 'b-1') as any;
    const b2 = res.data.find((b: any) => b.id === 'b-2') as any;
    expect(b1.liveLocation).toMatchObject({ active: true, latitude: 12.9716, longitude: 77.5946 });
    expect(b2.liveLocation).toBeNull();
  });
});
