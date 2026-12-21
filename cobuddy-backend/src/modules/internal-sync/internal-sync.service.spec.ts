import { InternalSyncService } from './internal-sync.service';

describe('authoritative booking synchronization', () => {
  it('does not reopen a completed booking after an old start event', async () => {
    const prisma = {
      booking: {
        findUnique: jest.fn().mockResolvedValue({ id: 'booking', status: 'COMPLETED' }),
        update: jest.fn(),
      },
    };
    await expect(
      new InternalSyncService(prisma as any).syncBooking({
        bookingId: 'booking',
        status: 'active',
      }),
    ).resolves.toMatchObject({ ignored: true, status: 'COMPLETED' });
    expect(prisma.booking.update).not.toHaveBeenCalled();
  });
  it('does not fabricate identities, city or payment state for an incomplete new booking', async () => {
    const prisma = {
      booking: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn() },
      city: { create: jest.fn() },
      customer: { create: jest.fn() },
      companion: { create: jest.fn() },
    };
    await expect(
      new InternalSyncService(prisma as any).syncBooking({ bookingId: 'new', status: 'pending' }),
    ).rejects.toThrow('mapping is required');
    expect(prisma.booking.upsert).not.toHaveBeenCalled();
    expect(prisma.city.create).not.toHaveBeenCalled();
    expect(prisma.customer.create).not.toHaveBeenCalled();
    expect(prisma.companion.create).not.toHaveBeenCalled();
  });

  it('does not manufacture payment, reconciliation, escrow, or payout records from a booking status sync', async () => {
    const booking = { id: 'booking-1', status: 'PENDING', escrowReleaseAt: null };
    const prisma = {
      booking: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue(booking),
        update: jest.fn(),
      },
      city: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'city-1',
          cityCode: 'BLR',
          name: { en: 'Bengaluru' },
          active: true,
        }),
      },
      customer: {
        findUnique: jest.fn().mockResolvedValue({ id: 'customer-1', name: 'Customer One' }),
      },
      companion: {
        findUnique: jest.fn().mockResolvedValue({ id: 'companion-1', name: 'Companion One' }),
      },
      sessionAuditLog: { create: jest.fn().mockResolvedValue({}) },
      wallet: { upsert: jest.fn() },
      walletTransaction: { create: jest.fn() },
      reconciliationRecord: { create: jest.fn() },
      payout: { create: jest.fn() },
    };
    const service = new InternalSyncService(prisma as any);

    await expect(
      service.syncBooking({
        bookingId: 'booking-1',
        customerId: 'customer-1',
        companionId: 'companion-1',
        cityId: 'city-1',
        activityName: 'Coffee Meetup',
        venueName: 'Cafe One',
        startTime: '2026-11-01T10:00:00.000Z',
        endTime: '2026-11-01T12:00:00.000Z',
        durationMins: 120,
        status: 'pending',
        bookingAmount: 100,
        platformFeeAmount: 20,
        companionNetAmount: 80,
        paymentStatus: 'pending',
      }),
    ).resolves.toMatchObject({ success: true, bookingId: 'booking-1' });

    expect(prisma.booking.update).not.toHaveBeenCalled();
    expect(prisma.wallet.upsert).not.toHaveBeenCalled();
    expect(prisma.walletTransaction.create).not.toHaveBeenCalled();
    expect(prisma.reconciliationRecord.create).not.toHaveBeenCalled();
    expect(prisma.payout.create).not.toHaveBeenCalled();
  });
  it('rejects unknown source states instead of mapping them to pending', async () => {
    await expect(
      new InternalSyncService({} as any).syncBooking({ bookingId: 'booking', status: 'unknown' }),
    ).rejects.toThrow('Unsupported source booking status');
  });
});

describe('authoritative review synchronization', () => {
  it('stores a real companion-authored review without inventing a customer record', async () => {
    const prisma = {
      customer: {
        findUnique: jest.fn().mockResolvedValue({ id: 'customer-1' }),
        create: jest.fn(),
      },
      companion: {
        findUnique: jest.fn().mockResolvedValue({ id: 'companion-1' }),
        create: jest.fn(),
      },
      review: {
        upsert: jest.fn().mockImplementation(({ create }) => ({ ...create, id: 'review-1' })),
      },
      city: { create: jest.fn(), findFirst: jest.fn() },
    };
    const service = new InternalSyncService(prisma as any);

    await expect(
      service.syncReview({
        bookingId: 'booking-1',
        byCompanionId: 'companion-1',
        toCustomerId: 'customer-1',
        rating: 4,
      }),
    ).resolves.toMatchObject({ success: true, reviewId: 'review-1' });

    expect(prisma.review.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          bookingId_byCompanionId_toCustomerId: {
            bookingId: 'booking-1',
            byCompanionId: 'companion-1',
            toCustomerId: 'customer-1',
          },
        },
        update: {},
        create: expect.objectContaining({
          moderationStatus: 'PENDING',
          byCustomerId: undefined,
          byCompanionId: 'companion-1',
          toCustomerId: 'customer-1',
        }),
      }),
    );
    expect(prisma.customer.create).not.toHaveBeenCalled();
    expect(prisma.companion.create).not.toHaveBeenCalled();
    expect(prisma.city.create).not.toHaveBeenCalled();
  });

  it('leaves a review pending for retry when a referenced identity has not synced', async () => {
    const prisma = {
      customer: { findUnique: jest.fn().mockResolvedValue(null) },
      companion: { findUnique: jest.fn().mockResolvedValue({ id: 'companion-1' }) },
      review: { upsert: jest.fn() },
      city: { create: jest.fn(), findFirst: jest.fn() },
    };
    const service = new InternalSyncService(prisma as any);

    await expect(
      service.syncReview({
        bookingId: 'booking-1',
        byCustomerId: 'customer-1',
        toCompanionId: 'companion-1',
        rating: 5,
      }),
    ).rejects.toThrow('not synchronized to Admin yet');
    expect(prisma.review.upsert).not.toHaveBeenCalled();
    expect(prisma.city.create).not.toHaveBeenCalled();
  });

  it('rejects reviews without a single explicit author and recipient', async () => {
    const service = new InternalSyncService({} as any);
    await expect(service.syncReview({ bookingId: 'booking-1', rating: 5 })).rejects.toThrow(
      'exactly one author',
    );
  });
});

describe('authoritative onboarding synchronization', () => {
  it('refuses a KYC case without persisted document and selfie URLs', async () => {
    const prisma = {
      city: { findMany: jest.fn(), create: jest.fn() },
      companion: { findUnique: jest.fn(), create: jest.fn() },
      customer: { findUnique: jest.fn(), create: jest.fn() },
      verificationCase: { upsert: jest.fn() },
    };
    const service = new InternalSyncService(prisma as any);

    await expect(
      service.syncVerificationCase({
        applicantId: 'companion-1',
        applicantType: 'COMPANION',
        documentType: 'AADHAAR',
      }),
    ).rejects.toThrow('Real document type, document URL, and selfie URL are required.');

    expect(prisma.city.findMany).not.toHaveBeenCalled();
    expect(prisma.companion.create).not.toHaveBeenCalled();
    expect(prisma.verificationCase.upsert).not.toHaveBeenCalled();
  });

  it('does not assign an application to a default or unrelated city', async () => {
    const prisma = {
      city: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
      companion: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn() },
      companionApplication: { upsert: jest.fn() },
    };
    const service = new InternalSyncService(prisma as any);

    await expect(
      service.syncCompanionApplication({
        companionId: 'companion-1',
        firstName: 'Test',
        lastName: 'Companion',
        phone: '+910000000001',
        cityName: 'Missing City',
      }),
    ).rejects.toThrow('No active Admin city matches the supplied city.');

    expect(prisma.city.create).not.toHaveBeenCalled();
    expect(prisma.companion.create).not.toHaveBeenCalled();
    expect(prisma.companionApplication.upsert).not.toHaveBeenCalled();
  });
});

describe('authoritative report synchronization', () => {
  it('rejects placeholder target IDs and implicit user types', async () => {
    const service = new InternalSyncService({} as any);

    await expect(
      service.syncUserReport({
        reporterId: 'customer-1',
        reporterType: 'CUSTOMER',
        reportedUserId: 'unknown_companion',
        reportedUserType: 'COMPANION',
        categoryCode: 'SAFETY',
        description: 'Test report',
      } as any),
    ).rejects.toThrow('real user IDs and explicit reporter and reported-user types');
    await expect(
      service.syncUserReport({
        reporterId: 'customer-1',
        reportedUserId: 'companion-1',
        categoryCode: 'SAFETY',
        description: 'Test report',
      } as any),
    ).rejects.toThrow('real user IDs and explicit reporter and reported-user types');
  });
});

describe('dispute and SOS resolution synchronization', () => {
  it('syncs dispute for existing booking and clears booking sosTriggered when SOS resolves', async () => {
    const prisma: any = {
      booking: {
        findFirst: jest.fn().mockResolvedValue({ id: 'booking-1', status: 'IN_PROGRESS' }),
        update: jest.fn().mockResolvedValue({}),
        findUnique: jest.fn().mockResolvedValue({ id: 'booking-1' }),
      },
      disputeReason: { findFirst: jest.fn().mockResolvedValue({ id: 'reason-1', code: 'other' }) },
      bookingDispute: { upsert: jest.fn().mockResolvedValue({ id: 'dispute-1' }) },
      sOSAlert: {
        upsert: jest
          .fn()
          .mockResolvedValue({ id: 'sos-1', alertRef: 'SOS-CUST-1', bookingId: 'booking-1' }),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const service = new InternalSyncService(prisma);

    await expect(
      service.syncDispute({
        bookingId: 'booking-1',
        raisedBy: 'CUSTOMER',
        reason: 'other',
        description: 'Customer dispute details',
      }),
    ).resolves.toMatchObject({ success: true, disputeId: 'dispute-1', bookingId: 'booking-1' });
    expect(prisma.bookingDispute.upsert).toHaveBeenCalledTimes(1);

    await service.syncSosAlert({
      alertRef: 'SOS-CUST-1',
      userId: 'customer-1',
      userType: 'CUSTOMER',
      bookingId: 'booking-1',
      status: 'RESOLVED_FALSE_ALARM',
    });
    expect(prisma.booking.update).toHaveBeenCalledWith({
      where: { id: 'booking-1' },
      data: { sosTriggered: false },
    });
  });
});

describe('legal consent synchronization and audit trail', () => {
  it('saves consent once per published policy version, writes an AuditLog, and deduplicates retries', async () => {
    const published = [
      { id: 'pol-terms', docKey: 'TERMS', version: '1.0' },
      { id: 'pol-privacy', docKey: 'PRIVACY', version: '1.0' },
    ];
    const stored: Array<{
      documentId: string;
      userId: string;
      userType: string;
      ipAddress: string;
    }> = [];
    const prisma: any = {
      policyDocument: { findMany: jest.fn().mockResolvedValue(published) },
      policyConsent: {
        findMany: jest
          .fn()
          .mockImplementation(async ({ where }: any) =>
            stored.filter(
              (r) =>
                r.userId === where.userId &&
                r.userType === where.userType &&
                where.documentId.in.includes(r.documentId),
            ),
          ),
        createMany: jest.fn().mockImplementation(async ({ data }: any) => {
          for (const row of data) {
            if (
              !stored.some(
                (s) =>
                  s.documentId === row.documentId &&
                  s.userId === row.userId &&
                  s.userType === row.userType,
              )
            ) {
              stored.push(row);
            }
          }
          return { count: data.length };
        }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    };

    const service = new InternalSyncService(prisma);
    const first = await service.syncLegalConsent({
      userId: 'cust-1',
      userType: 'CUSTOMER',
      policies: [
        { policyId: 'pol-terms', docKey: 'TERMS', version: '1.0' },
        { policyId: 'pol-privacy', docKey: 'PRIVACY', version: '1.0' },
      ],
      requestId: 'req-123',
      ipAddress: '10.0.0.1',
    });

    expect(first).toMatchObject({ success: true, alreadyAccepted: false, savedCount: 2 });
    expect(stored).toHaveLength(2);
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);

    const retry = await service.syncLegalConsent({
      userId: 'cust-1',
      userType: 'CUSTOMER',
      policies: [
        { policyId: 'pol-terms', docKey: 'TERMS', version: '1.0' },
        { policyId: 'pol-privacy', docKey: 'PRIVACY', version: '1.0' },
      ],
      requestId: 'req-124',
      ipAddress: '10.0.0.1',
    });

    expect(retry).toMatchObject({ success: true, alreadyAccepted: true, savedCount: 0 });
    expect(stored).toHaveLength(2);
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('rejects stale or unpublished policy versions with ConflictException', async () => {
    const prisma: any = {
      policyDocument: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'pol-terms-v2', docKey: 'TERMS', version: '2.0' }]),
      },
      policyConsent: { findMany: jest.fn(), createMany: jest.fn() },
      auditLog: { create: jest.fn() },
    };
    const service = new InternalSyncService(prisma);

    await expect(
      service.syncLegalConsent({
        userId: 'cust-1',
        userType: 'CUSTOMER',
        policies: [{ policyId: 'pol-terms-v1', docKey: 'TERMS', version: '1.0' }],
      }),
    ).rejects.toThrow('not the currently published version');
    expect(prisma.policyConsent.createMany).not.toHaveBeenCalled();
  });
});

describe('mirror phone collision guard', () => {
  it('throws clear ConflictException without creating a duplicate customer or leaking phone', async () => {
    const prisma: any = {
      booking: { findUnique: jest.fn().mockResolvedValue(null), upsert: jest.fn() },
      city: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'city-1',
          cityCode: 'BLR',
          name: { en: 'Bengaluru' },
          active: true,
        }),
      },
      customer: {
        findUnique: jest.fn().mockImplementation(({ where }: any) => {
          if (where.id) return Promise.resolve(null);
          if (where.phone) return Promise.resolve({ id: 'old-cust-id' });
          return Promise.resolve(null);
        }),
        create: jest.fn(),
      },
      companion: {
        findUnique: jest.fn().mockResolvedValue({ id: 'comp-1', name: 'Companion One' }),
        create: jest.fn(),
      },
    };
    const service = new InternalSyncService(prisma);

    await expect(
      service.syncBooking({
        bookingId: 'bk-collision-1',
        customerId: 'new-cust-id',
        customerName: 'New Test Customer',
        customerPhone: '+919999900001',
        companionId: 'comp-1',
        cityId: 'city-1',
        activityName: 'Coffee Meetup',
        venueName: 'Cafe One',
        startTime: '2026-11-01T10:00:00.000Z',
        endTime: '2026-11-01T12:00:00.000Z',
        durationMins: 120,
        status: 'pending',
        bookingAmount: 100,
        platformFeeAmount: 20,
        companionNetAmount: 80,
        paymentStatus: 'pending',
      }),
    ).rejects.toThrow('Customer phone is already mapped to a different Admin mirror ID');

    expect(prisma.customer.create).not.toHaveBeenCalled();
    expect(prisma.booking.upsert).not.toHaveBeenCalled();
  });
});

describe('Mobile submission retries', () => {
  it('leaves a reviewed case alone for identical evidence and rejects a different applicant', async () => {
    const data = {
      applicantId: 'c',
      applicantType: 'CUSTOMER',
      documentType: 'ID',
      idDocumentUrl: '/private/front',
      selfieUrl: '/private/selfie',
    };
    const verificationCase = {
      findUnique: jest.fn().mockResolvedValue({
        ...data,
        id: 'old',
        status: 'APPROVED',
        backgroundDeclarationUrl: null,
      }),
      update: jest.fn(),
    };
    const service = new InternalSyncService({
      customer: { findUnique: jest.fn().mockResolvedValue({ id: 'c' }) },
      verificationCase,
    } as any);
    await expect(service.syncVerificationCase(data as any)).resolves.toMatchObject({
      caseId: 'old',
    });
    await expect(
      service.syncVerificationCase({
        ...data,
        applicantId: 'other',
        caseRef: 'VC-CUSTOMER-c',
      } as any),
    ).rejects.toThrow('already in use');
    expect(verificationCase.update).not.toHaveBeenCalled();
  });
  it('refuses a decision from the mobile application', async () => {
    await expect(
      new InternalSyncService({} as any).syncCompanionApplication({
        applicationStatus: 'APPROVED',
      } as any),
    ).rejects.toThrow('Only new applications');
  });
});
