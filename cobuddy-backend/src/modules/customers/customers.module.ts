import { Module } from '@nestjs/common';
import { InternalSyncModule } from '@/modules/internal-sync/internal-sync.module';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';
import { BookingHistoryService } from './services/booking-history.service';
import { TransactionHistoryService } from './services/transaction-history.service';

@Module({
  imports: [InternalSyncModule],
  controllers: [CustomersController],
  providers: [CustomersService, BookingHistoryService, TransactionHistoryService],
  exports: [CustomersService],
})
export class CustomersModule {}
