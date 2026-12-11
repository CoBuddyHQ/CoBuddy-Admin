import { ConfigService } from '@nestjs/config';
import { ThrottlerModuleOptions } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import Redis from 'ioredis';
import {
  buildRedisConnectionOptions,
  closeRedisClient,
  createRedisClient,
  isRedisClusterUrl,
} from './redis';

export function createThrottleOptions(config: ConfigService): ThrottlerModuleOptions {
  const environment = config.get<string>('NODE_ENV');
  const createRedisStorage = () => {
    const redisUrl = config.getOrThrow<string>('REDIS_URL');
    if (isRedisClusterUrl(redisUrl)) {
      const cluster = createRedisClient(redisUrl, {
        keyPrefix: 'admin:throttle:',
        connectTimeout: 5_000,
        commandTimeout: 3_000,
        maxRetriesPerRequest: 1,
        isCluster: true,
      });
      const storage =
        cluster instanceof Redis
          ? new ThrottlerStorageRedisService(cluster)
          : new ThrottlerStorageRedisService(cluster);
      storage.onModuleDestroy = () => {
        void closeRedisClient(cluster);
      };
      return storage;
    }

    return new ThrottlerStorageRedisService(
      redisUrl,
      buildRedisConnectionOptions(redisUrl, {
        keyPrefix: 'admin:throttle:',
        connectTimeout: 5_000,
        commandTimeout: 3_000,
        maxRetriesPerRequest: 1,
      }),
    );
  };

  return {
    // Named throttlers all apply to every route. Use one bucket with per-route overrides.
    throttlers: [{ name: 'default', ttl: 60_000, limit: 120 }],
    skipIf: () => environment === 'test',
    ...(['production', 'staging'].includes(environment || '')
      ? {
          storage: createRedisStorage(),
        }
      : {}),
  };
}
