import { Module } from '@nestjs/common';
import { MarketingController } from './marketing.controller';
import { MarketingService } from './marketing.service';
import { InternalServiceGuard } from '@/common/guards/internal-service.guard';
import { MasterDataModule } from '@/modules/master-data/master-data.module';

@Module({
  imports: [MasterDataModule],
  controllers: [MarketingController],
  providers: [MarketingService, InternalServiceGuard],
})
export class MarketingModule {}
