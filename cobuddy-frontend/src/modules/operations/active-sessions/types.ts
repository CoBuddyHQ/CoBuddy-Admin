export type SessionActorType = 'CUSTOMER' | 'COMPANION' | 'ADMIN' | 'SYSTEM';

export type ParticipantResolutionStatus = 'RESOLVED' | 'DELETED' | 'UNAVAILABLE';

export interface ResolvedParticipantSummary {
  id: string | null;
  name: string;
  accountType: 'CUSTOMER' | 'COMPANION';
  resolutionStatus: ParticipantResolutionStatus;
}

export interface SessionTimelineEntry {
  id: string;
  timestamp: string;
  eventType: string;
  label: string;
  actorType: string | null;
  actorId: string | null;
  actorLabel: string;
  note: string | null;
}

export type SessionViewGroup = 'ACTIVE' | 'ENDED' | 'PRE_START';

export interface SessionSummary {
  id: string;
  bookingId: string;
  bookingRef: string;
  sessionId: string | null;
  customerSessionId: string | null;
  companionSessionId: string | null;
  customer: ResolvedParticipantSummary;
  companion: ResolvedParticipantSummary;
  service: string;
  venueName: string;
  venueCity: string | null;
  status: string;
  viewGroup: SessionViewGroup;
  sosTriggered: boolean;
  scheduledStart: string;
  scheduledEnd: string;
  scheduledDurationMins: number;
  actualStartTime: string | null;
  actualEndTime: string | null;
  actualDurationMins: number | null;
  lastUpdatedAt: string;
  endedBy: {
    actorType: SessionActorType | null;
    actorId: string | null;
    actorLabel: 'Customer' | 'Companion' | 'Admin' | 'System' | 'Not recorded';
    reason: string | null;
  };
  timeline?: SessionTimelineEntry[];
}

export type SessionDetails = SessionSummary;

export interface SessionCounts {
  active: number;
  ended: number;
  sos: number;
  total: number;
}

export type SessionViewTab = 'active' | 'ended' | 'all';

export interface SessionsListResponse {
  items: SessionSummary[];
  counts: SessionCounts;
  serverTime: string;
}

export interface SessionsFilterParams {
  view?: SessionViewTab;
  status?: string;
  q?: string;
}

export type RealtimeConnectionState = 'connecting' | 'live' | 'reconnecting' | 'error';

export interface SessionStreamEvent {
  eventId: string;
  type: 'session.created' | 'session.updated' | 'session.ended' | string;
  bookingId: string;
  sessionId?: string | null;
  status: string;
  cityId?: string | null;
  updatedAt: string;
  actorType?: string | null;
  source?: string | null;
}

export interface ActiveSession {
  id: string;
  sessionId: string | null;
  bookingRef: string;
  customerName: string;
  companionName: string;
  venueName: string;
  status: string;
  startedAt: string | null;
  lastUpdatedAt: string;
  durationMins: number;
  sosTriggered?: boolean;
}
