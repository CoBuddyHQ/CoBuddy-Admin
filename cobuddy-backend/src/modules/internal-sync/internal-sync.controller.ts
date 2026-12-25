import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Public } from '@/common/decorators/auth.decorators';
import { InternalServiceGuard } from '@/common/guards/internal-service.guard';
import { InternalSyncService } from './internal-sync.service';
import { SyncBookingDto } from './dto/sync-booking.dto';
import { SyncReviewDto } from './dto/sync-review.dto';
import { SyncVerificationCaseDto } from './dto/sync-verification-case.dto';
import { SyncCompanionApplicationDto } from './dto/sync-companion-application.dto';
import { SyncUserReportDto } from './dto/sync-user-report.dto';
import { SyncTicketDto, SyncTicketMessageDto } from './dto/sync-ticket.dto';
import { SyncSosAlertDto } from './dto/sync-sos.dto';
import { SyncDisputeDto } from './dto/sync-dispute.dto';
import { SyncLegalConsentDto } from './dto/sync-legal-consent.dto';
import { StopSessionLocationDto, SyncSessionLocationDto } from './dto/sync-session-location.dto';
import { AcknowledgeViolationDto, SyncAppealDto } from './dto/sync-appeal.dto';
import { SyncProfileChangeRequestDto } from './dto/sync-profile-change-request.dto';
import { SyncCustomerDto } from './dto/sync-customer.dto';
import { SyncCompanionDto } from './dto/sync-companion.dto';

@Controller('internal')
export class InternalSyncController {
  constructor(private readonly service: InternalSyncService) {}

  @Get('master-data/bundle')
  @Public()
  @UseGuards(InternalServiceGuard)
  async getMasterDataBundle() {
    return this.service.getMasterDataBundle();
  }

  @Post('bookings/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncBooking(@Body() dto: SyncBookingDto) {
    return this.service.syncBooking(dto);
  }

  @Post('reviews/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncReview(@Body() dto: SyncReviewDto) {
    return this.service.syncReview(dto);
  }

  @Post('verification/cases/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncVerificationCase(@Body() dto: SyncVerificationCaseDto) {
    return this.service.syncVerificationCase(dto);
  }

  @Post('companion-applications/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncCompanionApplication(@Body() dto: SyncCompanionApplicationDto) {
    return this.service.syncCompanionApplication(dto);
  }

  @Post('reports/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncUserReport(@Body() dto: SyncUserReportDto) {
    return this.service.syncUserReport(dto);
  }

  @Post('tickets/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncSupportTicket(@Body() dto: SyncTicketDto) {
    return this.service.syncSupportTicket(dto);
  }

  @Post('tickets/:id/messages/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncTicketMessage(@Param('id') id: string, @Body() dto: SyncTicketMessageDto) {
    return this.service.syncTicketMessage(id, dto);
  }

  @Post('sos/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncSosAlert(@Body() dto: SyncSosAlertDto) {
    return this.service.syncSosAlert(dto);
  }

  @Post('disputes/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncDispute(@Body() dto: SyncDisputeDto) {
    return this.service.syncDispute(dto);
  }

  @Post('customers/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncCustomer(@Body() dto: SyncCustomerDto) {
    return this.service.syncCustomer(dto);
  }

  @Post('companions/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncCompanion(@Body() dto: SyncCompanionDto) {
    return this.service.syncCompanion(dto);
  }

  @Post('legal-consents/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncLegalConsent(@Body() dto: SyncLegalConsentDto) {
    return this.service.syncLegalConsent(dto);
  }

  @Post('sessions/location/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncSessionLocation(@Body() dto: SyncSessionLocationDto) {
    return this.service.syncSessionLocation(dto);
  }

  @Post('sessions/location/stop')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async stopSessionLocation(@Body() dto: StopSessionLocationDto) {
    return this.service.stopSessionLocation(dto);
  }

  @Post('moderation/appeals')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async submitBanAppeal(@Body() dto: SyncAppealDto) {
    return this.service.submitBanAppeal(dto);
  }

  @Get('moderation/account-state/:userType/:userId')
  @Public()
  @UseGuards(InternalServiceGuard)
  async getAccountModerationState(
    @Param('userType') userType: string,
    @Param('userId') userId: string,
  ) {
    return this.service.getAccountModerationState(userType, userId);
  }

  @Post('moderation/violations/acknowledge')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async acknowledgePolicyViolation(@Body() dto: AcknowledgeViolationDto) {
    return this.service.acknowledgePolicyViolation(dto);
  }

  @Post('profile-change-requests/sync')
  @Public()
  @UseGuards(InternalServiceGuard)
  @HttpCode(HttpStatus.OK)
  async syncProfileChangeRequest(@Body() dto: SyncProfileChangeRequestDto) {
    return this.service.syncProfileChangeRequest(dto);
  }
}
