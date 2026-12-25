import { ConflictException, ForbiddenException } from '@nestjs/common';
import { CustomersService } from './customers.service';
import { CompanionsService } from '../companions/companions.service';
import {
  CUSTOMER_PUBLIC_SELECT,
  COMPANION_PUBLIC_SELECT,
  BANK_ACCOUNT_PUBLIC_SELECT,
} from '@/common/public-selects';

describe('Directory responses and wallet adjustments', () => {
  const prevSecret = process.env.INTERNAL_SERVICE_SECRET;
  const prevCustomerUrl = process.env.CUSTOMER_API_URL;
  const prevCompanionUrl = process.env.COMPANION_API_URL;

  beforeEach(() => {
    process.env.INTERNAL_SERVICE_SECRET = 'unit-test-secret-value';
    process.env.CUSTOMER_API_URL = 'https://customer.example.test';
    process.env.COMPANION_API_URL = 'https://companion.example.test';
  });

  afterAll(() => {
    process.env.INTERNAL_SERVICE_SECRET = prevSecret;
    process.env.CUSTOMER_API_URL = prevCustomerUrl;
    process.env.COMPANION_API_URL = prevCompanionUrl;
  });

  it('uses explicit public selects and honest sync status for customer mutations', async () => {
    const db: any = {
      customer: {
        findUnique: jest.fn().mockResolvedValue({ id: 'c', phone: '+919999999999' }),
        update: jest.fn().mockResolvedValue({ id: 'c' }),
      },
    };
    const service = new CustomersService(db);
    await service.findOne('c');
    const sync = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 204 }));
    try {
      const res = await service.updateStatus('c', { status: 'SUSPENDED' });
      expect(sync).toHaveBeenCalledWith(
        expect.stringMatching(/\/customers\/c\/ban$/),
        expect.objectContaining({ method: 'POST' }),
      );
      expect(res.syncStatus).toBe('SYNCED');
    } finally {
      sync.mockRestore();
    }
    await expect(
      service.updateVerificationStatus('c', { verificationStatus: 'VERIFIED' }),
    ).rejects.toThrow(ConflictException);
    expect(db.customer.findUnique.mock.calls[0][0].select).toMatchObject(CUSTOMER_PUBLIC_SELECT);
    for (const [query] of db.customer.update.mock.calls)
      expect(query.select).toEqual(CUSTOMER_PUBLIC_SELECT);
    expect(CUSTOMER_PUBLIC_SELECT).not.toHaveProperty('passwordHash');
  });

  it('exposes safe presence fields and never selects passwords or full bank account numbers', async () => {
    const db: any = {
      companion: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'c',
          isOnline: true,
          isAvailable: true,
          presenceUpdatedAt: new Date(),
        }),
      },
      bankAccount: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue({ id: 'bank' }),
        update: jest.fn().mockResolvedValue({ id: 'bank' }),
      },
    };
    const service = new CompanionsService(db);
    const found = await service.findOne('c');
    await service.getBankAccounts('c');
    await service.approveBankAccount('c', 'bank');
    expect(db.companion.findUnique.mock.calls[0][0].select.bankAccounts.select).toEqual(
      BANK_ACCOUNT_PUBLIC_SELECT,
    );
    expect(db.bankAccount.findMany.mock.calls[0][0].select).toEqual(BANK_ACCOUNT_PUBLIC_SELECT);
    expect(db.bankAccount.update.mock.calls[0][0].select).toEqual(BANK_ACCOUNT_PUBLIC_SELECT);
    expect(COMPANION_PUBLIC_SELECT).toMatchObject({
      isOnline: true,
      isAvailable: true,
      presenceReason: true,
      presenceUpdatedAt: true,
    });
    expect(found.data.effectivePresence).toBe('AVAILABLE');
    expect(COMPANION_PUBLIC_SELECT).not.toHaveProperty('passwordHash');
    expect(BANK_ACCOUNT_PUBLIC_SELECT).not.toHaveProperty('accountNumber');
    await expect(
      service.updateVerificationStatus('c', { verificationStatus: 'VERIFIED' }),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks arbitrary manual wallet balance edits with ForbiddenException', async () => {
    const db: any = {
      customer: { findUnique: jest.fn(), update: jest.fn() },
      wallet: { upsert: jest.fn(), updateMany: jest.fn() },
      walletTransaction: { create: jest.fn() },
      $transaction: jest.fn(),
    };
    const service = new CustomersService(db);
    const dto = { type: 'CREDIT', amount: 500, description: 'Manual edit attempt' } as const;
    await expect(
      service.adjustWallet('c', dto, { sub: 'admin', name: 'Admin' } as any),
    ).rejects.toThrow(ForbiddenException);
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.wallet.updateMany).not.toHaveBeenCalled();
    expect(db.walletTransaction.create).not.toHaveBeenCalled();
  });
});
