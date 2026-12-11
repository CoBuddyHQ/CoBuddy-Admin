import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { RootController } from './root.controller';

describe('RootController readiness and health checks', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reports connected postgres and redis on health and ready endpoints', async () => {
    const ping = jest.fn().mockResolvedValue('PONG');
    const quit = jest.fn().mockResolvedValue('OK');
    const clusterSpy = jest
      .spyOn(Redis, 'Cluster')
      .mockImplementation(() => ({ on: jest.fn(), ping, quit, disconnect: jest.fn() }) as any);
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
    const config = new ConfigService({
      REDIS_URL:
        'rediss://default:secret@cobuddy-redis-dev-avinash.indiasouthcentral.redis.azure.net:10000',
    });

    const controller = new RootController(prisma as any, config);
    const health = await controller.health();
    const ready = await controller.readiness();

    expect(health.data.services).toEqual({ postgres: 'connected', redis: 'connected' });
    expect(ready.data.services).toEqual({ postgres: 'connected', redis: 'connected' });
    expect(ping).toHaveBeenCalledTimes(2);
    expect(clusterSpy).toHaveBeenCalledWith(
      [{ host: 'cobuddy-redis-dev-avinash.indiasouthcentral.redis.azure.net', port: 10000 }],
      expect.objectContaining({
        redisOptions: expect.objectContaining({
          keyPrefix: 'admin:health:',
        }),
      }),
    );

    await controller.onModuleDestroy();
    expect(quit).toHaveBeenCalledTimes(1);
  });

  it('throws 503 when either postgres or redis check fails', async () => {
    jest.spyOn(Redis, 'Cluster').mockImplementation(
      () =>
        ({
          on: jest.fn(),
          ping: jest.fn().mockRejectedValue(new Error('Redis down')),
          quit: jest.fn().mockResolvedValue('OK'),
          disconnect: jest.fn(),
        }) as any,
    );
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([{ 1: 1 }]) };
    const config = new ConfigService({
      REDIS_URL:
        'rediss://default:secret@cobuddy-redis-dev-avinash.indiasouthcentral.redis.azure.net:10000',
    });

    const controller = new RootController(prisma as any, config);
    await expect(controller.readiness()).rejects.toBeInstanceOf(ServiceUnavailableException);
    await controller.onModuleDestroy();
  });
});
