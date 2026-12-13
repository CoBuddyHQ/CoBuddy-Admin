import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class SyncAcceptedPolicyItemDto {
  @IsOptional()
  @IsString()
  policyId?: string;

  @IsOptional()
  @IsString()
  docKey?: string;

  @IsOptional()
  @IsString()
  version?: string;
}

export class SyncLegalConsentDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsIn(['CUSTOMER', 'COMPANION'])
  userType: 'CUSTOMER' | 'COMPANION';

  @IsOptional()
  @IsString()
  userName?: string;

  @IsOptional()
  @IsString()
  userPhone?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SyncAcceptedPolicyItemDto)
  policies?: SyncAcceptedPolicyItemDto[];

  @IsOptional()
  @IsString()
  acceptedAt?: string;

  @IsOptional()
  @IsString()
  ipAddress?: string;

  @IsOptional()
  @IsString()
  userAgent?: string;

  @IsOptional()
  @IsString()
  requestId?: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;
}
