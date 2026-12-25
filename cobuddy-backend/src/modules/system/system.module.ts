import { Module } from '@nestjs/common';
import { ConfigController } from './config.controller';
import { ConfigService } from './config.service';
import { AppConfigsController } from './app-configs.controller';
import { AppConfigsService } from './app-configs.service';
import { RootController } from './root.controller';
import { SyncStatusController } from './sync-status.controller';
import { PrismaModule } from '@/prisma/prisma.module';
import { MasterDataModule } from '@/modules/master-data/master-data.module';
import { InternalSyncModule } from '@/modules/internal-sync/internal-sync.module';

@Module({
  imports: [PrismaModule, MasterDataModule, InternalSyncModule],
  controllers: [ConfigController, AppConfigsController, RootController, SyncStatusController],
  providers: [ConfigService, AppConfigsService],
  exports: [ConfigService, AppConfigsService],
})
export class SystemModule {}
