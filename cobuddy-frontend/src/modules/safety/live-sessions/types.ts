import type { SessionSummary } from '@/modules/operations/active-sessions/types';

export interface LiveSession {
  id: string;
  bookingRef: string;
  sessionId: string | null;
  customerId: string;
  customerName: string;
  companionId: string;
  companionName: string;
  service: string;
  venueName: string;
  venueCity: string | null;
  venueLocation?: { lat: number; lng: number } | null;
  checkInStatus?: string | null;
  status: string;
  sosTriggered: boolean;
  startTime: string;
  endTime: string;
  actualStartTime: string | null;
  lastUpdatedAt: string;
  telemetryActive: boolean;
  telemetryStatusLabel: string;
  sessionSummary?: SessionSummary;
}
