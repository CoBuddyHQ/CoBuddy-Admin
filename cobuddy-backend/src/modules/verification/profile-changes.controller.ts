import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { StaffRole } from '@prisma/client';
import { AllowModule, Roles } from '@/common/decorators/auth.decorators';
import { AuditLog } from '@/common/decorators/audit-log.decorator';
import { AuthStaffPayload, CurrentUser } from '@/common/decorators/current-user.decorator';
import { ProfileChangeDecisionDto } from './dto/profile-change-decision.dto';
import { VerificationService } from './verification.service';

@Controller('verification/profile-changes')
@AllowModule('verification')
export class ProfileChangesController {
  constructor(private readonly service: VerificationService) {}

  @Get()
  list(
    @Query('status') status: string | undefined,
    @Query('applicantType') applicantType: string | undefined,
    @Query('page') page: string | undefined,
    @Query('pageSize') pageSize: string | undefined,
    @CurrentUser() user: AuthStaffPayload,
  ) {
    return this.service.listProfileChanges(
      {
        status,
        applicantType,
        page: page ? Number(page) : 1,
        pageSize: pageSize ? Number(pageSize) : 20,
      },
      user,
    );
  }

  @Post(':id/decision')
  @Roles(StaffRole.SUPER_ADMIN, StaffRole.MODERATOR)
  @AuditLog({
    action: 'PROFILE_CHANGE_DECISION',
    module: 'verification',
    resourceType: 'ProfileChangeRequest',
    resourceIdParam: 'id',
    captureDiff: true,
  })
  decide(
    @Param('id') id: string,
    @Body() dto: ProfileChangeDecisionDto,
    @CurrentUser() user: AuthStaffPayload,
  ) {
    return this.service.decideProfileChange(id, dto, user);
  }
}
