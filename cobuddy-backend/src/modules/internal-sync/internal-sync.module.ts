import { Module } from '@nestjs/common';
import { InternalSyncController } from './internal-sync.controller';
import { InternalSyncService } from './internal-sync.service';
import { SessionsRealtimeService } from './sessions-realtime.service';
import { AdminOutboxService } from './admin-outbox.service';
import { InternalServiceGuard } from '@/common/guards/internal-service.guard';
import { PrismaModule } from '@/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [InternalSyncController],
  providers: [
    InternalSyncService,
    SessionsRealtimeService,
    AdminOutboxService,
    InternalServiceGuard,
  ],
  exports: [InternalSyncService, SessionsRealtimeService, AdminOutboxService],
})
export class InternalSyncModule {}
