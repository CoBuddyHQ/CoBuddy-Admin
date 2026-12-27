import { IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';
import { Transform } from 'class-transformer';

const emptyStringToUndefined = ({
  value,
  obj,
  key,
}: {
  value: unknown;
  obj?: Record<string, unknown>;
  key: string;
}) => {
  const raw = obj && Object.prototype.hasOwnProperty.call(obj, key) ? obj[key] : value;
  if (raw === null || raw === undefined) return undefined;
  if (typeof raw === 'string' && raw.trim() === '') return undefined;
  return raw;
};

export class SyncSosAlertDto {
  @IsString()
  @IsOptional()
  id?: string;

  @IsString()
  @IsOptional()
  alertRef?: string;

  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsNotEmpty()
  userType: 'CUSTOMER' | 'COMPANION';

  @IsString()
  @IsOptional()
  bookingId?: string;

  @Transform(emptyStringToUndefined)
  @IsNumber()
  @IsOptional()
  lat?: number;

  @Transform(emptyStringToUndefined)
  @IsNumber()
  @IsOptional()
  lng?: number;

  @IsString()
  @IsOptional()
  status?: string;

  @IsOptional()
  authoritiesContacted?: boolean;

  @IsString()
  @IsOptional()
  audioClipUrl?: string;
}
