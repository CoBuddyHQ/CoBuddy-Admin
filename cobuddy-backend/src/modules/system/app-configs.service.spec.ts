import { BadRequestException } from '@nestjs/common';
import { AppConfigsService } from './app-configs.service';

describe('AppConfigsService booking policy validation', () => {
  const makeService = () => {
    const prisma = {
      appConfig: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest
          .fn()
          .mockImplementation(async ({ create }: any) => ({ id: 'cfg-1', ...create })),
        create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'cfg-1', ...data })),
        update: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 'cfg-1', ...data })),
      },
      systemDefault: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const masterData = { invalidateBundleCache: jest.fn() };
    return { service: new AppConfigsService(prisma as any, masterData as any), prisma, masterData };
  };

  it('accepts a valid booking-policy-v2 admin-system-config', async () => {
    const { service, prisma, masterData } = makeService();
    const res = await service.upsertByKey('admin-system-config', {
      value: {
        booking: {
          timezone: 'Asia/Kolkata',
          advanceWindowDays: 7,
          bookNowLeadMinutes: 60,
          bookNowMaxHoursAway: 2,
          allowCrossMidnightEnd: false,
          minAcceptWindowMinutes: 5,
          bookNowPayHoldMinutes: 10,
          travelPrepMinutes: 30,
          betweenSessionGapMinutes: 30,
          durationOptionsHours: [1, 2, 3],
        },
      },
    } as any);
    expect(res.data.configKey).toBe('admin-system-config');
    expect(prisma.appConfig.upsert).toHaveBeenCalledTimes(1);
    expect(masterData.invalidateBundleCache).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid IANA timezone', async () => {
    const { service } = makeService();
    await expect(
      service.upsertByKey('admin-system-config', {
        value: { booking: { timezone: 'Not/A_Real_Zone' } },
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects bookNowLeadMinutes exceeding bookNowMaxHoursAway * 60', async () => {
    const { service } = makeService();
    await expect(
      service.upsertByKey('admin-system-config', {
        value: { booking: { bookNowLeadMinutes: 150, bookNowMaxHoursAway: 2 } },
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects minAccept + bookNowPayHold + travelPrep exceeding bookNowMaxHoursAway * 60', async () => {
    const { service } = makeService();
    await expect(
      service.upsertByKey('admin-system-config', {
        value: {
          booking: {
            bookNowMaxHoursAway: 1,
            minAcceptWindowMinutes: 20,
            bookNowPayHoldMinutes: 20,
            travelPrepMinutes: 30,
          },
        },
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects invalid or duplicate durationOptionsHours and non-boolean allowCrossMidnightEnd', async () => {
    const { service } = makeService();
    await expect(
      service.upsertByKey('admin-system-config', {
        value: { booking: { durationOptionsHours: [1, 1, 2] } },
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.upsertByKey('admin-system-config', {
        value: { booking: { durationOptionsHours: [0, 2] } },
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.upsertByKey('admin-system-config', {
        value: { booking: { allowCrossMidnightEnd: 'yes' } },
      } as any),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
