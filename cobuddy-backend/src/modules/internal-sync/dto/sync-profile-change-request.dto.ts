import { IsIn, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export class SyncProfileChangeRequestDto {
  @IsString()
  @IsNotEmpty()
  id: string;

  @IsString()
  @IsIn(['CUSTOMER', 'COMPANION'])
  applicantType: 'CUSTOMER' | 'COMPANION';

  @IsString()
  @IsNotEmpty()
  applicantId: string;

  @IsString()
  @IsOptional()
  @MaxLength(120)
  applicantName?: string;

  @IsString()
  @IsOptional()
  @MaxLength(40)
  applicantPhone?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  cityName?: string;

  @IsObject()
  requestedFields: Record<string, unknown>;

  @IsObject()
  previousSnapshot: Record<string, unknown>;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  reason?: string;

  @IsString()
  @IsIn(['PENDING_REVIEW', 'APPROVED', 'REJECTED'])
  @IsOptional()
  status?: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';

  @IsString()
  @IsOptional()
  @IsIn(['pending_review', 'not_configured', 'matched', 'mismatch'])
  faceMatchStatus?: string;

  @IsString()
  @IsOptional()
  createdAt?: string;
}
