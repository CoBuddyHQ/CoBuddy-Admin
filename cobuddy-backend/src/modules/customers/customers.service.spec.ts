import { ForbiddenException } from '@nestjs/common';
import { CustomersService } from './customers.service';
import { CompanionsService } from '../companions/companions.service';
import {
  CUSTOMER_PUBLIC_SELECT,
  COMPANION_PUBLIC_SELECT,
  BANK_ACCOUNT_PUBLIC_SELECT,
} from '@/common/public-selects';

describe('Directory responses and wallet adjustments', () => {
  it('uses explicit public selects for customer reads and mutations', async () => {
    const db: any = {
      customer: {
        findUnique: jest.fn().mockResolvedValue({ id: 'c' }),
        update: jest.fn().mockResolvedValue({ id: 'c' }),
      },
    };
    const service = new CustomersService(db);
    await service.findOne('c');
    const sync = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 204 }));
    try {
      await service.updateStatus('c', { status: 'SUSPENDED' });
      expect(sync).toHaveBeenCalledWith(
        expect.stringMatching(/\/customers\/c\/ban$/),
        expect.objectContaining({ method: 'POST' }),
      );
    } finally {
      sync.mockRestore();
    }
    await service.updateVerificationStatus('c', { verificationStatus: 'VERIFIED' });
    expect(db.customer.findUnique.mock.calls[0][0].select).toMatchObject(CUSTOMER_PUBLIC_SELECT);
    for (const [query] of db.customer.update.mock.calls)
      expect(query.select).toEqual(CUSTOMER_PUBLIC_SELECT);
    expect(CUSTOMER_PUBLIC_SELECT).not.toHaveProperty('passwordHash');
  });

  it('never selects companion passwords or full bank account numbers', async () => {
    const db: any = {
      companion: { findUnique: jest.fn().mockResolvedValue({ id: 'c' }) },
      bankAccount: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue({ id: 'bank' }),
        update: jest.fn().mockResolvedValue({ id: 'bank' }),
      },
    };
    const service = new CompanionsService(db);
    await service.findOne('c');
    await service.getBankAccounts('c');
    await service.approveBankAccount('c', 'bank');
    expect(db.companion.findUnique.mock.calls[0][0].select.bankAccounts.select).toEqual(
      BANK_ACCOUNT_PUBLIC_SELECT,
    );
    expect(db.bankAccount.findMany.mock.calls[0][0].select).toEqual(BANK_ACCOUNT_PUBLIC_SELECT);
    expect(db.bankAccount.update.mock.calls[0][0].select).toEqual(BANK_ACCOUNT_PUBLIC_SELECT);
    expect(COMPANION_PUBLIC_SELECT).not.toHaveProperty('passwordHash');
    expect(BANK_ACCOUNT_PUBLIC_SELECT).not.toHaveProperty('accountNumber');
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
