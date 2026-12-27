import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { InternalSyncService } from './internal-sync.service';
import { SyncBookingDto } from './dto/sync-booking.dto';
import { SyncSosAlertDto } from './dto/sync-sos.dto';
import { envSchema } from '../../config/env.validation';
import { SafetyApiService } from '../safety-api/safety-api.service';

describe('45-bug audit regressions (Admin BE)', () => {
  it('P0 #04: syncSosAlert preserves stored GPS/authoritiesContacted on updates and backfills bookingId', async () => {
    let upsertArgs: any;
    const prisma: any = {
      booking: {
        findUnique: jest.fn().mockResolvedValue({ id: 'bk-sos-1' }),
        update: jest.fn().mockResolvedValue({}),
      },
      sOSAlert: {
        findUnique: jest.fn().mockResolvedValue({ id: 'sos-db-1', bookingId: null }),
        upsert: jest.fn().mockImplementation(async (args) => {
          upsertArgs = args;
          return { id: 'sos-db-1', alertRef: args.where.alertRef, bookingId: 'bk-sos-1' };
        }),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    const service = new InternalSyncService(prisma);

    await service.syncSosAlert({
      alertRef: 'SOS-KEEP-COORDS',
      userId: 'cust-1',
      userType: 'CUSTOMER',
      bookingId: 'bk-sos-1',
      status: 'INVESTIGATING',
    });

    expect(upsertArgs.update.lat).toBeUndefined();
    expect(upsertArgs.update.lng).toBeUndefined();
    expect(upsertArgs.update.authoritiesContacted).toBeUndefined();
    expect(upsertArgs.update.bookingId).toBe('bk-sos-1');

    // Deterministic key when alertRef and id omitted
    await service.syncSosAlert({ userId: 'cust-x', userType: 'CUSTOMER', status: 'TRIGGERED' });
    const ref1 = upsertArgs.where.alertRef;
    await service.syncSosAlert({ userId: 'cust-x', userType: 'CUSTOMER', status: 'TRIGGERED' });
    const ref2 = upsertArgs.where.alertRef;
    expect(ref1).toBe(ref2);
    expect(ref1).toMatch(/^SOS-DET-/);
  });

  it('P1 #19: envSchema accepts empty GOOGLE_MAPS_ENABLED and GOOGLE_MAPS_MODE strings', () => {
    const parsed = envSchema.safeParse({
      NODE_ENV: 'development',
      PORT: '4000',
      DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
      REDIS_URL: 'redis://localhost:6379',
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_REFRESH_SECRET: 'b'.repeat(32),
      JWT_MFA_SECRET: 'c'.repeat(32),
      ENCRYPTION_KEY_PII: '0123456789abcdef'.repeat(4),
      GOOGLE_MAPS_ENABLED: '',
      GOOGLE_MAPS_MODE: '',
    });
    expect(parsed.success).toBe(true);
  });

  it('P1 #23: SyncBookingDto and SyncSosAlertDto transform blank coordinate strings to undefined instead of 0', async () => {
    const bk = plainToInstance(
      SyncBookingDto,
      { bookingId: 'b1', status: 'pending', venueLat: '', venueLng: '  ' },
      { enableImplicitConversion: true },
    );
    const sos = plainToInstance(
      SyncSosAlertDto,
      { userId: 'u1', userType: 'CUSTOMER', lat: '', lng: '' },
      { enableImplicitConversion: true },
    );
    expect(bk.venueLat).toBeUndefined();
    expect(bk.venueLng).toBeUndefined();
    expect(sos.lat).toBeUndefined();
    expect(sos.lng).toBeUndefined();
    expect(await validate(bk)).toHaveLength(0);
    expect(await validate(sos)).toHaveLength(0);
  });

  it('P1 #22: SafetyApiService includes bookingId: null SOS alerts for operators assigned to the user city', async () => {
    const findManyMock = jest.fn().mockResolvedValue([]);
    const prisma: any = {
      customer: { findMany: jest.fn().mockResolvedValue([{ id: 'cust-city-a' }]) },
      companion: { findMany: jest.fn().mockResolvedValue([{ id: 'comp-city-a' }]) },
      sOSAlert: { findMany: findManyMock },
    };
    const svc = new SafetyApiService(prisma);
    await svc.getSosAlerts(
      { sub: 'op-1', roles: ['SAFETY_OPERATOR'], cityScopeIds: ['city-a'] } as any,
      true,
    );

    expect(findManyMock).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: expect.arrayContaining([
            { booking: { cityId: { in: ['city-a'] } } },
            { bookingId: null, userType: 'CUSTOMER', userId: { in: ['cust-city-a'] } },
            { bookingId: null, userType: 'COMPANION', userId: { in: ['comp-city-a'] } },
          ]),
        }),
      }),
    );
  });
});
