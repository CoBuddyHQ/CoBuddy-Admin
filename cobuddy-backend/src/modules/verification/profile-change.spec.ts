import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { VerificationService } from './verification.service';

describe('Admin VerificationService — ProfileChangeRequest workflow', () => {
  const superAdmin = {
    sub: 'staff-1',
    name: 'Lead Reviewer',
    roles: [StaffRole.SUPER_ADMIN],
    cityScopeIds: [],
  } as any;

  const cityModerator = {
    sub: 'staff-2',
    name: 'Indore Mod',
    roles: [StaffRole.MODERATOR],
    cityScopeIds: ['city-ind'],
  } as any;

  const makePrisma = (row: any) => {
    const tx = {
      profileChangeRequest: {
        findUnique: jest.fn().mockResolvedValue(row),
        findUniqueOrThrow: jest.fn().mockImplementation(async () => ({
          ...row,
          status: 'APPROVED',
        })),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      customer: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      companion: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    return {
      profileChangeRequest: tx.profileChangeRequest,
      customer: tx.customer,
      companion: tx.companion,
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };
  };

  it('requires a rejection reason and enforces city scope', async () => {
    const row = {
      id: 'pcr-1',
      applicantType: 'CUSTOMER',
      applicantId: 'cust-1',
      cityId: 'city-pun',
      status: 'PENDING_REVIEW',
      requestedFields: { name: 'New Name' },
      auditLog: [],
    };
    const svc = new VerificationService(makePrisma(row) as any);

    await expect(
      svc.decideProfileChange('pcr-1', { decision: 'REJECTED' }, superAdmin),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      svc.decideProfileChange('pcr-1', { decision: 'APPROVED' }, cityModerator),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('prevents deciding an already-decided request and approves atomically', async () => {
    const decided = { id: 'pcr-done', status: 'REJECTED', cityId: 'city-ind' };
    await expect(
      new VerificationService(makePrisma(decided) as any).decideProfileChange(
        'pcr-done',
        { decision: 'APPROVED' },
        superAdmin,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const pending = {
      id: 'pcr-2',
      applicantType: 'CUSTOMER',
      applicantId: 'cust-2',
      cityId: 'city-ind',
      status: 'PENDING_REVIEW',
      requestedFields: { name: 'Updated Name' },
      auditLog: [],
    };
    const prisma = makePrisma(pending);
    const res = await new VerificationService(prisma as any).decideProfileChange(
      'pcr-2',
      { decision: 'APPROVED' },
      superAdmin,
    );
    expect(res.data.status).toBe('APPROVED');
    expect(prisma.customer.updateMany).toHaveBeenCalledWith({
      where: { id: 'cust-2' },
      data: { name: 'Updated Name' },
    });
  });
});
