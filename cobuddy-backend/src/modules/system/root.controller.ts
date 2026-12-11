import {
  Controller,
  Get,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '@/common/decorators/auth.decorators';
import { closeRedisClient, createRedisClient, ManagedRedisClient } from '@/config/redis';
import { PrismaService } from '@/prisma/prisma.module';

@Controller()
export class RootController implements OnModuleDestroy {
  private readonly logger = new Logger(RootController.name);
  private readonly redis: ManagedRedisClient;
  constructor(
    private prisma: PrismaService,
    config: ConfigService,
  ) {
    this.redis = createRedisClient(config.getOrThrow<string>('REDIS_URL'), {
      keyPrefix: 'admin:health:',
      connectTimeout: 8_000,
      commandTimeout: 5_000,
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      logger: this.logger,
    });
  }

  async onModuleDestroy() {
    await closeRedisClient(this.redis);
  }

  @Get()
  @Public()
  root() {
    return { data: { name: 'CoBuddy Admin Backend', version: '0.1.0', health: '/api/health' } };
  }

  @Get('health')
  @Public()
  @SkipThrottle()
  async health() {
    return this.checkReadiness();
  }

  @Get('health/ready')
  @Public()
  @SkipThrottle()
  async readiness() {
    return this.checkReadiness();
  }

  private async checkReadiness() {
    const [database, cache] = await Promise.allSettled([
      this.prisma.$queryRaw`SELECT 1`,
      this.redis.ping(),
    ]);
    const services = {
      postgres: database.status === 'fulfilled' ? 'connected' : 'error',
      redis: cache.status === 'fulfilled' ? 'connected' : 'error',
    };
    if (database.status === 'rejected' || cache.status === 'rejected') {
      throw new ServiceUnavailableException({
        message: 'Dependencies unavailable',
        details: services,
      });
    }
    return {
      data: { status: 'ok', timestamp: new Date().toISOString(), services, version: '0.1.0' },
    };
  }
}
