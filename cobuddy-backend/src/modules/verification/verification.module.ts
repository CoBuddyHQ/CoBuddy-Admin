import { Module } from '@nestjs/common';
import { VerificationCasesController } from './verification-cases.controller';
import { ProfileChangesController } from './profile-changes.controller';
import { ThresholdsController } from './thresholds.controller';
import { VerificationService } from './verification.service';

@Module({
  controllers: [VerificationCasesController, ProfileChangesController, ThresholdsController],
  providers: [VerificationService],
  exports: [VerificationService],
})
export class VerificationModule {}
