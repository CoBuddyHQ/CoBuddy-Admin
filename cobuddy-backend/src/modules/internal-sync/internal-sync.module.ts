import { Module } from '@nestjs/common';
import { InternalSyncController } from './internal-sync.controller';
import { InternalSyncService } from './internal-sync.service';
import { SessionsRealtimeService } from './sessions-realtime.service';
import { InternalServiceGuard } from '@/common/guards/internal-service.guard';
import { PrismaModule } from '@/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [InternalSyncController],
  providers: [InternalSyncService, SessionsRealtimeService, InternalServiceGuard],
  exports: [InternalSyncService, SessionsRealtimeService],
})
export class InternalSyncModule {}
