export interface LiveLocationTelemetry {
  active: boolean;
  consentGranted: boolean;
  latitude?: number;
  longitude?: number;
  accuracy?: number | null;
  provider?: string | null;
  actorType?: string | null;
  updatedAt?: string;
  ageSeconds?: number;
  isStale?: boolean;
  stoppedAt?: string;
  reason?: string;
}

export interface LiveBookingMarker {
  id: string;
  sessionId: string;
  companionName: string;
  userName: string;
  latitude: number | null;
  longitude: number | null;
  venueLatitude: number | null;
  venueLongitude: number | null;
  liveLocation: LiveLocationTelemetry | null;
  status: 'ARRIVING' | 'IN_PROGRESS' | 'EXTENDED';
}
