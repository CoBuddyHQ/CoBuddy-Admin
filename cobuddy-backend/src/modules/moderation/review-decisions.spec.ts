import { ModerationService } from './moderation.service';
import { ConflictException } from '@nestjs/common';
describe('Review decisions', () => {
  const actor = { sub: 'staff', roles: ['SUPER_ADMIN'] } as any;
  it('does not reopen removed feedback', async () => {
    const service = new ModerationService({
      review: { findFirst: async () => ({ moderationStatus: 'REMOVED' }) },
    } as any);
    await expect(service.approveReview('id', actor)).rejects.toBeInstanceOf(ConflictException);
    await expect(service.flagReview('id', actor)).rejects.toBeInstanceOf(ConflictException);
  });
  it('requires a reason and rejects concurrent changes', async () => {
    const update = jest.fn().mockRejectedValue({ code: 'P2025' });
    const service = new ModerationService({
      review: { findFirst: async () => ({ moderationStatus: 'PENDING' }), update },
    } as any);
    await expect(service.removeReview('id', { reason: '  ' }, actor)).rejects.toThrow('reason');
    expect(update).not.toHaveBeenCalled();
    await expect(service.removeReview('id', { reason: 'spam' }, actor)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 'id', moderationStatus: 'PENDING' }),
      }),
    );
  });
});
