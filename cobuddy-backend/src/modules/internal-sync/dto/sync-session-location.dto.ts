import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class SyncSessionLocationDto {
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsIn(['COMPANION', 'CUSTOMER'])
  userType: 'COMPANION' | 'CUSTOMER';

  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(10000)
  accuracy?: number;

  @IsString()
  @IsNotEmpty()
  timestamp: string;

  @IsBoolean()
  consentGranted: boolean;

  @IsOptional()
  @IsString()
  provider?: string;
}

export class StopSessionLocationDto {
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @IsOptional()
  @IsString()
  userId?: string;

  @IsOptional()
  @IsIn(['COMPANION', 'CUSTOMER', 'SYSTEM'])
  userType?: 'COMPANION' | 'CUSTOMER' | 'SYSTEM';

  @IsOptional()
  @IsString()
  reason?: string;
}
