import { IsString, IsNotEmpty, IsOptional, IsIn, IsBoolean } from 'class-validator';

export class SyncVerificationCaseDto {
  @IsString()
  @IsOptional()
  caseRef?: string;

  @IsString()
  @IsNotEmpty()
  applicantId: string;

  @IsString()
  @IsIn(['CUSTOMER', 'COMPANION'])
  @IsNotEmpty()
  applicantType: 'COMPANION' | 'CUSTOMER';

  @IsString()
  @IsOptional()
  applicantName?: string;

  @IsString()
  @IsOptional()
  applicantPhone?: string;

  @IsString()
  @IsOptional()
  cityName?: string;

  @IsString()
  @IsNotEmpty()
  documentType?: string;

  @IsString()
  @IsOptional()
  idDocumentUrl?: string;

  @IsString()
  @IsOptional()
  backDocUrl?: string;

  @IsString()
  @IsNotEmpty()
  selfieUrl?: string;

  @IsString()
  @IsOptional()
  livenessUrl?: string;

  @IsString()
  @IsOptional()
  backgroundDeclarationUrl?: string;

  @IsString()
  @IsOptional()
  legalName?: string;

  @IsString()
  @IsOptional()
  maskedDocNumber?: string;

  @IsString()
  @IsOptional()
  provider?: string;

  @IsBoolean()
  @IsOptional()
  isSandbox?: boolean;

  @IsString()
  @IsOptional()
  verificationReference?: string;

  @IsString()
  @IsOptional()
  status?: string;
}
