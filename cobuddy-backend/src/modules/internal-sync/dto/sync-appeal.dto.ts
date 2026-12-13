import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class SyncAppealDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsIn(['CUSTOMER', 'COMPANION'])
  userType: 'CUSTOMER' | 'COMPANION';

  @IsString()
  @IsNotEmpty()
  reason: string;

  @IsOptional()
  @IsString()
  details?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  banId?: string;
}

export class AcknowledgeViolationDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsIn(['CUSTOMER', 'COMPANION'])
  userType: 'CUSTOMER' | 'COMPANION';

  @IsString()
  @IsNotEmpty()
  violationId: string;
}
