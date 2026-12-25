import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

const ALLOWED_GENDERS = ['MALE', 'FEMALE', 'NON_BINARY', 'OTHER', 'UNSPECIFIED'] as const;
const ALLOWED_KYC_STATUSES = [
  'not_started',
  'pending',
  'in_progress',
  'under_review',
  'submitted',
  'verified',
  'approved',
  'rejected',
  'resubmit_required',
] as const;

export class SyncCustomerDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  id: string;

  @IsString()
  @IsOptional()
  @MaxLength(120)
  name?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  phone: string;

  @IsEmail()
  @IsOptional()
  @MaxLength(180)
  email?: string;

  @IsString()
  @IsOptional()
  @MaxLength(120)
  city?: string;

  @IsString()
  @IsOptional()
  @MaxLength(32)
  @IsIn([...ALLOWED_GENDERS, 'male', 'female', 'non_binary', 'other', 'unspecified'])
  gender?: string;

  @IsString()
  @IsOptional()
  @IsIn(ALLOWED_KYC_STATUSES)
  kycStatus?: string;

  @IsString()
  @IsOptional()
  @MaxLength(32)
  @IsIn(['active', 'inactive', 'suspended', 'banned', 'ACTIVE', 'INACTIVE', 'SUSPENDED', 'BANNED'])
  accountStatus?: string;
}
