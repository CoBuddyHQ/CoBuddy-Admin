import { IsString, IsNotEmpty, IsOptional, IsNumber } from 'class-validator';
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

export class SyncBookingDto {
  @IsString()
  @IsNotEmpty()
  bookingId: string;

  @IsString()
  @IsOptional()
  bookingRef?: string;

  @IsString()
  @IsOptional()
  customerId?: string;

  @IsString()
  @IsOptional()
  customerName?: string;

  @IsString()
  @IsOptional()
  customerPhone?: string;

  @IsString()
  @IsOptional()
  companionId?: string;

  @IsString()
  @IsOptional()
  companionName?: string;

  @IsString()
  @IsOptional()
  companionPhone?: string;

  @IsString()
  @IsOptional()
  cityId?: string;

  @IsString()
  @IsOptional()
  cityName?: string;

  @IsString()
  @IsOptional()
  activityName?: string;

  @IsString()
  @IsOptional()
  venueName?: string;

  @IsString()
  @IsOptional()
  venueAddress?: string;

  @IsString()
  @IsOptional()
  venueArea?: string;

  @IsString()
  @IsOptional()
  venueCity?: string;

  @Transform(emptyStringToUndefined)
  @IsNumber()
  @IsOptional()
  venueLat?: number;

  @Transform(emptyStringToUndefined)
  @IsNumber()
  @IsOptional()
  venueLng?: number;

  @IsString()
  @IsOptional()
  venuePlaceId?: string;

  @IsString()
  @IsOptional()
  startTime?: string;

  @IsString()
  @IsOptional()
  endTime?: string;

  @IsNumber()
  @IsOptional()
  durationMins?: number;

  @IsString()
  @IsNotEmpty()
  status: string;

  @IsNumber()
  @IsOptional()
  bookingAmount?: number;

  @IsNumber()
  @IsOptional()
  platformFeeAmount?: number;

  @IsNumber()
  @IsOptional()
  companionNetAmount?: number;

  @IsString()
  @IsOptional()
  paymentStatus?: string;

  @IsString()
  @IsOptional()
  cancelReason?: string;

  @IsString()
  @IsOptional()
  sessionId?: string;

  @IsString()
  @IsOptional()
  customerSessionId?: string;

  @IsString()
  @IsOptional()
  companionSessionId?: string;

  @IsString()
  @IsOptional()
  actualStartTime?: string;

  @IsString()
  @IsOptional()
  actualEndTime?: string;

  @IsString()
  @IsOptional()
  startedAt?: string;

  @IsString()
  @IsOptional()
  endedAt?: string;

  @IsString()
  @IsOptional()
  eventTimestamp?: string;

  @IsString()
  @IsOptional()
  eventId?: string;

  @IsString()
  @IsOptional()
  actorType?: string;

  @IsString()
  @IsOptional()
  actorId?: string;

  @IsString()
  @IsOptional()
  endedByActorType?: string;

  @IsString()
  @IsOptional()
  endedByActorId?: string;

  @IsString()
  @IsOptional()
  bookingMode?: string;

  @IsString()
  @IsOptional()
  acceptExpiresAt?: string;

  @IsString()
  @IsOptional()
  paymentDueAt?: string;

  @IsString()
  @IsOptional()
  policyVersion?: string;

  @IsString()
  @IsOptional()
  deliveryStatus?: string;
}
