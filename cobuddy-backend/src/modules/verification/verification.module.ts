import { Module } from '@nestjs/common';
import { VerificationCasesController } from './verification-cases.controller';
import { VerificationMediaController } from './verification-media.controller';
import { ProfileChangesController } from './profile-changes.controller';
import { ThresholdsController } from './thresholds.controller';
import { VerificationService } from './verification.service';
import { InternalSyncModule } from '@/modules/internal-sync/internal-sync.module';

@Module({
  imports: [InternalSyncModule],
  controllers: [
    VerificationMediaController,
    VerificationCasesController,
    ProfileChangesController,
    ThresholdsController,
  ],
  providers: [VerificationService],
  exports: [VerificationService],
})
export class VerificationModule {}
