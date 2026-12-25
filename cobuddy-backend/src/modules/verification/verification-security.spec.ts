import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { VerificationApplicantType, VerificationStatus } from '@prisma/client';
import { VerificationService } from './verification.service';
import { redactAuditValue } from '@/common/interceptors/audit-log.interceptor';

describe('VerificationService fail-closed approval & signed media security', () => {
  const staff = {
    sub: 'admin-1',
    name: 'Reviewer',
    roles: ['SUPER_ADMIN'],
    cityIds: [],
  } as any;

  it('blocks approving sandbox evidence as live verified', async () => {
    const prisma: any = {
      verificationCase: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'vc-sandbox',
          applicantId: 'cust-1',
          applicantType: VerificationApplicantType.CUSTOMER,
          status: VerificationStatus.PENDING_MANUAL_REVIEW,
          provider: null,
          reviewNotes: '[SANDBOX] Provider: CASHFREE_DIGILOCKER',
          idDocumentUrl: '/api/v1/kyc/files/documents/a.jpg',
          selfieUrl: '/api/v1/kyc/files/selfies/b.jpg',
          documentValid: true,
          livenessPass: true,
          submittedAt: new Date(),
        }),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };
    const service = new VerificationService(prisma as any);

    await expect(
      service.decideCase('vc-sandbox', { decision: VerificationStatus.APPROVED }, staff),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('blocks approving cases with missing selfie or failed liveness', async () => {
    const prisma: any = {
      verificationCase: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'vc-missing',
          applicantId: 'cust-1',
          applicantType: VerificationApplicantType.CUSTOMER,
          status: VerificationStatus.PENDING_MANUAL_REVIEW,
          provider: null,
          idDocumentUrl: '/api/v1/kyc/files/documents/a.jpg',
          selfieUrl: 'pending',
          submittedAt: new Date(),
        }),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };
    const service = new VerificationService(prisma as any);

    await expect(
      service.decideCase('vc-missing', { decision: VerificationStatus.APPROVED }, staff),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects tampered or malformed signed media proxy tokens', async () => {
    process.env.INTERNAL_SERVICE_SECRET = 'test-signing-secret-123456';
    const service = new VerificationService({} as any);
    await expect(service.proxySignedMedia('invalid.token', {} as any)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('redacts sensitive PII and payment fields in audit logs', () => {
    const cleaned = redactAuditValue({
      phone: '+919876543210',
      email: 'a@b.com',
      accountNumber: '1234567890',
      upiId: 'user@ybl',
      idDocumentUrl: '/secret/front.jpg',
      selfieUrl: '/secret/selfie.jpg',
      status: 'APPROVED',
    });

    expect(cleaned.phone).toBe('[REDACTED]');
    expect(cleaned.email).toBe('[REDACTED]');
    expect(cleaned.accountNumber).toBe('[REDACTED]');
    expect(cleaned.upiId).toBe('[REDACTED]');
    expect(cleaned.idDocumentUrl).toBe('[REDACTED]');
    expect(cleaned.selfieUrl).toBe('[REDACTED]');
    expect(cleaned.status).toBe('APPROVED');
  });
});
