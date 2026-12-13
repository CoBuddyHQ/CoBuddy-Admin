import { Module } from '@nestjs/common';
import { PrismaModule } from '@/prisma/prisma.module';
import { InternalSyncModule } from '@/modules/internal-sync/internal-sync.module';
import { OperationsApiController } from './operations-api.controller';
import { OperationsApiService } from './operations-api.service';

@Module({
  imports: [PrismaModule, InternalSyncModule],
  controllers: [OperationsApiController],
  providers: [OperationsApiService],
})
export class OperationsApiModule {}
