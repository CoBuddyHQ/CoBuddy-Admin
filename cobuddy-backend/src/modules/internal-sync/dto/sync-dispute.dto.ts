import { IsArray, IsOptional, IsString } from 'class-validator';

export class SyncDisputeDto {
  @IsString()
  bookingId: string;

  @IsString()
  raisedBy: string; // 'CUSTOMER' | 'COMPANION'

  @IsOptional()
  @IsString()
  reason?: string;

  @IsString()
  description: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  evidenceUrls?: string[];
}
