import { ServiceUnavailableException } from '@nestjs/common';
import { ModerationService } from './moderation.service';

describe('Unconfigured flagged chat integration', () => {
  const service = new ModerationService({} as any);
  let prevInternalSecret: string | undefined;
  let prevCustomerApiUrl: string | undefined;

  beforeEach(() => {
    prevInternalSecret = process.env.INTERNAL_SERVICE_SECRET;
    prevCustomerApiUrl = process.env.CUSTOMER_API_URL;
    delete process.env.INTERNAL_SERVICE_SECRET;
    delete process.env.CUSTOMER_API_URL;
  });

  afterEach(() => {
    if (prevInternalSecret === undefined) delete process.env.INTERNAL_SERVICE_SECRET;
    else process.env.INTERNAL_SERVICE_SECRET = prevInternalSecret;

    if (prevCustomerApiUrl === undefined) delete process.env.CUSTOMER_API_URL;
    else process.env.CUSTOMER_API_URL = prevCustomerApiUrl;
  });

  it('never presents fabricated chat records or transcripts as real evidence', async () => {
    await expect(service.listFlaggedChats({ page: 1, pageSize: 20 } as any)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    await expect(service.getFlaggedChat('chat-1')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
  it('distinguishes an upstream outage from an empty flagged chat list', async () => {
    process.env.INTERNAL_SERVICE_SECRET = 'test-fixture-only';
    const fetchStub = jest.spyOn(global, 'fetch').mockRejectedValue(new Error('upstream offline'));
    try {
      await expect(service.listFlaggedChats({ page: 1, pageSize: 20 })).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      fetchStub.mockResolvedValueOnce(Response.json({ data: [] }));

      await expect(service.listFlaggedChats({ page: 1, pageSize: 20 })).resolves.toEqual({
        data: [],
      });
    } finally {
      fetchStub.mockRestore();
    }
  });

  it('does not report a decision as saved when no storage integration exists', async () => {
    await expect(
      service.decideFlaggedChat('chat-1', { action: 'DISMISS' } as any, {} as any),
    ).rejects.toThrow('No decision was saved');
  });
});
