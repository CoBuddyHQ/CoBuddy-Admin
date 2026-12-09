import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { MasterDataModule } from '@/modules/master-data/master-data.module';

@Module({
  imports: [MasterDataModule],
  controllers: [CatalogController],
  providers: [CatalogService],
})
export class CatalogModule {}
