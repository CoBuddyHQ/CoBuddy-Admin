import {
  IsBoolean,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const ALLOWED_ACCOUNT_STATUSES = [
  'active',
  'inactive',
  'pending',
  'suspended',
  'banned',
  'ACTIVE',
  'INACTIVE',
  'PENDING',
  'SUSPENDED',
  'BANNED',
] as const;

export class SyncCompanionDto {
  @IsString()
  @IsOptional()
  @MaxLength(128)
  id?: string;

  @IsString()
  @IsOptional()
  @MaxLength(128)
  companionId?: string;

  @IsString()
  @IsOptional()
  @MaxLength(120)
  name?: string;

  @IsString()
  @IsOptional()
  @MaxLength(32)
  phone?: string;

  @IsString()
  @IsOptional()
  @MaxLength(120)
  city?: string;

  @IsString()
  @IsOptional()
  @IsIn(ALLOWED_ACCOUNT_STATUSES)
  accountStatus?: string;

  @IsBoolean()
  @IsOptional()
  isOnline?: boolean;

  @IsBoolean()
  @IsOptional()
  isAvailable?: boolean;

  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(160)
  presenceReason?: string | null;

  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsISO8601({ strict: false })
  lastActiveAt?: string | null;
}
