export interface RefundRequest {
  id: string;
  bookingId: string;
  userId: string;
  userName: string;
  amount: number;
  reason: string;
  evidenceUrls: string[];
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'PROCESSED' | 'FAILED';
  refundMethod?: string | null;
  gatewayRefundId?: string | null;
  requestedAt: string;
  processedAt?: string | null;
}

export interface BookingSettings {
  minBookingDurationMins: number;
  maxBookingDurationMins: number;
  cancellationGracePeriodMins: number;
  autoCancelUnacceptedMins: number;
  cancellationRefundTiers: {
    id: string;
    noticeHoursMin: number;
    noticeHoursMax: number | null;
    refundPercent: number;
  }[];
}
