import { Controller, Get, Post, Body, Param, Query } from '@nestjs/common';
import { VerificationService } from './verification.service';
import { ListCasesDto } from './dto/list-cases.dto';
import { DecisionDto } from './dto/decision.dto';
import { AllowModule, Roles } from '@/common/decorators/auth.decorators';
import { StaffRole } from '@prisma/client';
import { AuditLog } from '@/common/decorators/audit-log.decorator';
import { CurrentUser, AuthStaffPayload } from '@/common/decorators/current-user.decorator';

@Controller('verification/cases')
@AllowModule('verification')
export class VerificationCasesController {
  constructor(private service: VerificationService) {}

  @Get()
  list(@Query() dto: ListCasesDto, @CurrentUser() user: AuthStaffPayload) {
    return this.service.listCases(dto, user);
  }

  @Get('applicants/:applicantType/:applicantId/evidence-bundle')
  @Roles(StaffRole.SUPER_ADMIN, StaffRole.MODERATOR)
  @AuditLog({
    action: 'VIEW_APPLICANT_REVIEW_EVIDENCE',
    module: 'verification',
    resourceType: 'VerificationEvidence',
    resourceIdParam: 'applicantId',
  })
  getApplicantEvidence(
    @Param('applicantType') applicantType: string,
    @Param('applicantId') applicantId: string,
    @CurrentUser() user: AuthStaffPayload,
  ) {
    return this.service.getApplicantEvidenceBundle(applicantType, applicantId, user);
  }

  @Get(':id/evidence-bundle')
  @Roles(StaffRole.SUPER_ADMIN, StaffRole.MODERATOR)
  @AuditLog({
    action: 'VIEW_CASE_REVIEW_EVIDENCE',
    module: 'verification',
    resourceType: 'VerificationCase',
    resourceIdParam: 'id',
  })
  getEvidenceBundle(@Param('id') id: string, @CurrentUser() user: AuthStaffPayload) {
    return this.service.getCaseEvidenceBundle(id, user);
  }

  @Get(':id')
  @AuditLog({
    action: 'VIEW_VERIFICATION_CASE',
    module: 'verification',
    resourceType: 'VerificationCase',
    resourceIdParam: 'id',
  })
  get(@Param('id') id: string, @CurrentUser() user: AuthStaffPayload) {
    return this.service.getCase(id, user);
  }

  @Post(':id/decision')
  @Roles(StaffRole.SUPER_ADMIN, StaffRole.MODERATOR)
  @AuditLog({
    action: 'VERIFICATION_DECISION',
    module: 'verification',
    resourceType: 'VerificationCase',
    resourceIdParam: 'id',
    captureDiff: true,
  })
  decide(@Param('id') id: string, @Body() dto: DecisionDto, @CurrentUser() u: AuthStaffPayload) {
    return this.service.decideCase(id, dto, u);
  }

  @Post('re-run-auto-check/:caseId')
  @Roles(StaffRole.SUPER_ADMIN, StaffRole.MODERATOR)
  @AuditLog({
    action: 'VERIFICATION_RERUN_AUTO',
    module: 'verification',
    resourceType: 'VerificationCase',
    resourceIdParam: 'caseId',
  })
  rerunAuto(@Param('caseId') caseId: string, @CurrentUser() u: AuthStaffPayload) {
    return this.service.rerunAutoCheck(caseId, u);
  }
}
