import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { closeRedisClient, createRedisClient, ManagedRedisClient } from '@/config/redis';

export interface AdminSessionRealtimeEvent {
  eventId: string;
  type: 'session.updated' | 'session.created' | 'session.ended';
  bookingId: string;
  sessionId?: string | null;
  status: string;
  cityId?: string | null;
  updatedAt: string;
  actorType?: string | null;
  source?: string;
  originInstanceId?: string;
}

const SESSION_EVENTS_CHANNEL = 'cobuddy:admin:sessions:events';

@Injectable()
export class SessionsRealtimeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SessionsRealtimeService.name);
  private readonly emitter = new EventEmitter();
  private readonly instanceId = randomUUID();
  private publisher: ManagedRedisClient | null = null;
  private subscriber: ManagedRedisClient | null = null;

  constructor() {
    this.emitter.setMaxListeners(500);
  }

  async onModuleInit() {
    const redisUrl = process.env.REDIS_URL?.trim();
    if (!redisUrl || process.env.NODE_ENV === 'test') {
      return;
    }

    try {
      this.publisher = createRedisClient(redisUrl, {
        logger: this.logger,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
      });
      this.subscriber = createRedisClient(redisUrl, {
        logger: this.logger,
        lazyConnect: true,
        maxRetriesPerRequest: 1,
      });

      await Promise.all([this.publisher.connect(), this.subscriber.connect()]);
      await this.subscriber.subscribe(SESSION_EVENTS_CHANNEL);
      this.subscriber.on('message', (_channel: string, raw: string) => {
        try {
          const parsed = JSON.parse(raw) as AdminSessionRealtimeEvent;
          if (!parsed || parsed.originInstanceId === this.instanceId) return;
          this.emitter.emit('session', parsed);
        } catch {
          // Ignore malformed channel payloads
        }
      });
    } catch (error) {
      this.logger.warn(
        `Session realtime Redis bridge unavailable; falling back to local broadcast (${
          error instanceof Error ? error.message : 'unknown'
        })`,
      );
      await closeRedisClient(this.publisher);
      await closeRedisClient(this.subscriber);
      this.publisher = null;
      this.subscriber = null;
    }
  }

  async onModuleDestroy() {
    this.emitter.removeAllListeners('session');
    await Promise.allSettled([closeRedisClient(this.publisher), closeRedisClient(this.subscriber)]);
    this.publisher = null;
    this.subscriber = null;
  }

  async publishSessionEvent(
    event: Omit<AdminSessionRealtimeEvent, 'eventId' | 'originInstanceId'> & { eventId?: string },
  ): Promise<AdminSessionRealtimeEvent> {
    const payload: AdminSessionRealtimeEvent = {
      ...event,
      eventId: event.eventId || randomUUID(),
      originInstanceId: this.instanceId,
    };

    this.emitter.emit('session', payload);

    if (this.publisher) {
      try {
        await this.publisher.publish(SESSION_EVENTS_CHANNEL, JSON.stringify(payload));
      } catch (error) {
        this.logger.warn(
          `Redis publish failed for session event ${payload.bookingId}: ${
            error instanceof Error ? error.message : 'unknown'
          }`,
        );
      }
    }

    return payload;
  }

  subscribe(listener: (event: AdminSessionRealtimeEvent) => void): () => void {
    this.emitter.on('session', listener);
    return () => {
      this.emitter.off('session', listener);
    };
  }
}
