import { BookingStatus } from '@prisma/client';
import { InternalSyncService } from './internal-sync.service';

describe('InternalSyncService — session extension sync', () => {
  it('updates endTime, durationMins, and amounts when EXTENDED events arrive and deduplicates eventId', async () => {
    const existing = {
      id: 'book-1',
      customerId: 'cust-1',
      companionId: 'comp-1',
      cityId: 'city-1',
      status: BookingStatus.IN_PROGRESS,
      paymentStatus: 'completed',
      endTime: new Date('2026-12-24T13:00:00.000Z'),
      durationMins: 60,
      bookingAmount: 1330,
      platformFeeAmount: 150,
      companionNetAmount: 1000,
      statusChangedAt: new Date('2026-12-24T12:00:00.000Z'),
      updatedAt: new Date('2026-12-24T12:00:00.000Z'),
    };
    const prisma: any = {
      booking: {
        findUnique: jest.fn().mockResolvedValue(existing),
        update: jest.fn().mockImplementation(({ data }) => ({ ...existing, ...data })),
      },
      sessionAuditLog: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const realtime = { publishSessionEvent: jest.fn().mockResolvedValue({}) };
    const service = new InternalSyncService(prisma, realtime as any);

    const ext1End = '2026-12-24T13:30:00.000Z';
    const res1 = await service.syncBooking({
      bookingId: 'book-1',
      status: 'extended',
      endTime: ext1End,
      durationMins: 90,
      bookingAmount: 1995,
      platformFeeAmount: 225,
      companionNetAmount: 1500,
      eventId: 'ext_paid_ext-1',
      eventTimestamp: '2026-12-24T12:20:00.000Z',
      actorType: 'CUSTOMER',
      actorId: 'cust-1',
    });

    expect(res1.status).toBe(BookingStatus.EXTENDED);
    expect(prisma.booking.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: BookingStatus.EXTENDED,
          endTime: new Date(ext1End),
          durationMins: 90,
          bookingAmount: 1995,
          platformFeeAmount: 225,
          companionNetAmount: 1500,
        }),
      }),
    );

    // Second extension (+30 min more) MUST NOT be ignored even though status is already EXTENDED
    prisma.booking.findUnique.mockResolvedValueOnce({
      ...existing,
      status: BookingStatus.EXTENDED,
      endTime: new Date(ext1End),
      durationMins: 90,
      bookingAmount: 1995,
    });
    const ext2End = '2026-12-24T14:00:00.000Z';
    await service.syncBooking({
      bookingId: 'book-1',
      status: 'extended',
      endTime: ext2End,
      durationMins: 120,
      bookingAmount: 2660,
      platformFeeAmount: 300,
      companionNetAmount: 2000,
      eventId: 'ext_paid_ext-2',
      eventTimestamp: '2026-12-24T12:40:00.000Z',
      actorType: 'CUSTOMER',
      actorId: 'cust-1',
    });
    expect(prisma.booking.update).toHaveBeenCalledTimes(2);

    // Replay of ext-2 MUST be deduplicated
    prisma.sessionAuditLog.findMany.mockResolvedValueOnce([
      { details: { eventId: 'ext_paid_ext-2' } },
    ]);
    const dup = await service.syncBooking({
      bookingId: 'book-1',
      status: 'extended',
      endTime: ext2End,
      durationMins: 120,
      eventId: 'ext_paid_ext-2',
    });
    expect(dup.duplicate).toBe(true);
    expect(prisma.booking.update).toHaveBeenCalledTimes(2);
  });
});
