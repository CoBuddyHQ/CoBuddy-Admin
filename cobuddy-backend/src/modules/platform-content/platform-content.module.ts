import { Module } from '@nestjs/common';
import { ContentController } from './content.controller';
import { ContentService } from './content.service';
import { MasterDataModule } from '@/modules/master-data/master-data.module';

@Module({
  imports: [MasterDataModule],
  controllers: [ContentController],
  providers: [ContentService],
})
export class ContentModule {}
