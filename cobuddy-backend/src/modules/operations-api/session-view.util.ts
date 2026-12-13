import { BookingStatus } from '@prisma/client';

export const STARTED_ACTIVE_STATUSES: BookingStatus[] = [
  BookingStatus.IN_PROGRESS,
  BookingStatus.EXTENDED,
];

export const ENDED_SESSION_STATUSES: BookingStatus[] = [
  BookingStatus.COMPLETED,
  BookingStatus.CUSTOMER_CANCELLED,
  BookingStatus.COMPANION_CANCELLED,
  BookingStatus.COMPANION_EARLY_END,
  BookingStatus.NO_SHOW_CUSTOMER,
  BookingStatus.NO_SHOW_COMPANION,
  BookingStatus.ADMIN_CANCELLED,
];

export type SessionActorType = 'CUSTOMER' | 'COMPANION' | 'ADMIN' | 'SYSTEM';

export interface ResolvedParticipantSummary {
  id: string | null;
  name: string;
  accountType: 'CUSTOMER' | 'COMPANION';
  resolutionStatus: 'RESOLVED' | 'DELETED' | 'UNAVAILABLE';
}

export interface UpstreamIdentityRecord {
  id: string;
  name: string | null;
  accountType: 'CUSTOMER' | 'COMPANION';
  found: boolean;
  deleted: boolean;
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

export interface SessionSummaryDto {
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
  status: BookingStatus;
  viewGroup: 'ACTIVE' | 'ENDED' | 'PRE_START';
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

const AUTHORIZED_ACTORS = new Set<SessionActorType>(['CUSTOMER', 'COMPANION', 'ADMIN', 'SYSTEM']);

export function normalizeAuthorizedActor(value?: string | null): SessionActorType | null {
  if (!value || typeof value !== 'string') return null;
  const upper = value.trim().toUpperCase() as SessionActorType;
  return AUTHORIZED_ACTORS.has(upper) ? upper : null;
}

export function formatActorLabel(
  actor: SessionActorType | null,
): 'Customer' | 'Companion' | 'Admin' | 'System' | 'Not recorded' {
  switch (actor) {
    case 'CUSTOMER':
      return 'Customer';
    case 'COMPANION':
      return 'Companion';
    case 'ADMIN':
      return 'Admin';
    case 'SYSTEM':
      return 'System';
    default:
      return 'Not recorded';
  }
}

export function resolveParticipantSummary(
  id: string | null | undefined,
  accountType: 'CUSTOMER' | 'COMPANION',
  mirrorName: string | null | undefined,
  upstream?: UpstreamIdentityRecord | null,
): ResolvedParticipantSummary {
  const cleanId = id?.trim() || null;
  const roleWord = accountType === 'COMPANION' ? 'Companion' : 'Customer';
  if (!cleanId) {
    return {
      id: null,
      name: accountType === 'COMPANION' ? 'Unassigned Companion' : 'Unknown Customer',
      accountType,
      resolutionStatus: 'UNAVAILABLE',
    };
  }

  const mirrorClean = typeof mirrorName === 'string' ? mirrorName.trim() : '';

  if (upstream?.deleted) {
    const label = upstream.name?.trim() || mirrorClean;
    return {
      id: cleanId,
      name: label ? `${label} (Deleted profile)` : `Deleted ${roleWord} profile`,
      accountType,
      resolutionStatus: 'DELETED',
    };
  }

  if (upstream?.found && upstream.name?.trim()) {
    return {
      id: cleanId,
      name: upstream.name.trim(),
      accountType,
      resolutionStatus: 'RESOLVED',
    };
  }

  if (upstream && upstream.found === false && !mirrorClean) {
    return {
      id: cleanId,
      name: `${roleWord} profile unavailable`,
      accountType,
      resolutionStatus: 'UNAVAILABLE',
    };
  }

  if (mirrorClean) {
    return {
      id: cleanId,
      name: mirrorClean,
      accountType,
      resolutionStatus: 'RESOLVED',
    };
  }

  return {
    id: cleanId,
    name: `${roleWord} name unavailable`,
    accountType,
    resolutionStatus: 'UNAVAILABLE',
  };
}

function asIso(value: unknown): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isFinite(d.getTime()) ? d.toISOString() : null;
}

function asObject(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : {};
}

const EVENT_LABELS: Record<string, string> = {
  S2S_SYNC_PENDING_COMPANION_ACCEPT: 'Booking requested',
  S2S_SYNC_ARRIVING: 'Booking confirmed (pre-start)',
  S2S_SYNC_IN_PROGRESS: 'Session started',
  S2S_SYNC_EXTENDED: 'Session extended',
  S2S_SYNC_COMPLETED: 'Session completed',
  S2S_SYNC_CUSTOMER_CANCELLED: 'Cancelled by customer',
  S2S_SYNC_COMPANION_CANCELLED: 'Cancelled by companion',
  S2S_SYNC_COMPANION_EARLY_END: 'Ended early by companion',
  S2S_SYNC_ADMIN_CANCELLED: 'Cancelled by admin',
  S2S_SYNC_NO_SHOW_CUSTOMER: 'Customer marked no-show',
  S2S_SYNC_NO_SHOW_COMPANION: 'Companion marked no-show',
  S2S_SYNC_REJECTED_BY_COMPANION: 'Booking declined by companion',
  ADMIN_ENDED_SESSION: 'Ended by admin',
  ADMIN_SAFETY_CHECK: 'Safety check flagged',
  ADMIN_RESOLVED_SOS: 'SOS alert resolved',
  LIVE_LOCATION_PING: 'Safety telemetry update received',
  LIVE_LOCATION_STOPPED: 'Live location sharing stopped',
};

const START_EVENT_TYPES = new Set(['S2S_SYNC_IN_PROGRESS', 'S2S_SYNC_EXTENDED', 'SESSION_STARTED']);
const END_EVENT_TYPES = new Set([
  'ADMIN_ENDED_SESSION',
  'S2S_SYNC_COMPLETED',
  'S2S_SYNC_CUSTOMER_CANCELLED',
  'S2S_SYNC_COMPANION_CANCELLED',
  'S2S_SYNC_COMPANION_EARLY_END',
  'S2S_SYNC_ADMIN_CANCELLED',
  'S2S_SYNC_NO_SHOW_CUSTOMER',
  'S2S_SYNC_NO_SHOW_COMPANION',
  'SESSION_ENDED',
]);

export function summarizeBookingSession(
  booking: any,
  logs: any[],
  customer: ResolvedParticipantSummary,
  companion: ResolvedParticipantSummary,
  options: { includeTimeline?: boolean } = {},
): SessionSummaryDto {
  const orderedLogs = [...logs].sort((a, b) => {
    const aMs = new Date(a.timestamp).getTime();
    const bMs = new Date(b.timestamp).getTime();
    return aMs - bMs || String(a.id).localeCompare(String(b.id));
  });

  let sessionId: string | null = null;
  let customerSessionId: string | null = null;
  let companionSessionId: string | null = null;
  let actualStartTime: string | null = null;
  let actualEndTime: string | null = null;

  for (const log of orderedLogs) {
    const details = asObject(log.details);
    if (typeof details.customerSessionId === 'string' && details.customerSessionId.trim()) {
      customerSessionId = details.customerSessionId.trim();
    }
    if (typeof details.companionSessionId === 'string' && details.companionSessionId.trim()) {
      companionSessionId = details.companionSessionId.trim();
    }
    if (typeof details.sessionId === 'string' && details.sessionId.trim()) {
      sessionId = details.sessionId.trim();
    }

    const logStart = asIso(details.actualStart || details.startedAt);
    if (!actualStartTime && logStart) {
      actualStartTime = logStart;
    } else if (!actualStartTime && START_EVENT_TYPES.has(log.eventType)) {
      actualStartTime = asIso(log.timestamp);
    }

    if (ENDED_SESSION_STATUSES.includes(booking.status)) {
      const logEnd = asIso(details.actualEnd || details.endedAt);
      if (logEnd) {
        actualEndTime = logEnd;
      } else if (END_EVENT_TYPES.has(log.eventType)) {
        actualEndTime = asIso(log.timestamp);
      }
    }
  }

  const authoritativeSessionId = companionSessionId || sessionId || customerSessionId || null;

  const isEnded = ENDED_SESSION_STATUSES.includes(booking.status);
  const isActive = STARTED_ACTIVE_STATUSES.includes(booking.status);
  if (isEnded && !actualEndTime) {
    actualEndTime = asIso(booking.statusChangedAt) || asIso(booking.updatedAt);
  }

  let actualDurationMins: number | null = null;
  if (actualStartTime && actualEndTime) {
    const diffMs = new Date(actualEndTime).getTime() - new Date(actualStartTime).getTime();
    if (Number.isFinite(diffMs) && diffMs >= 0) {
      actualDurationMins = Math.round(diffMs / 60000);
    }
  }

  // Strictly attribute who ended the session ONLY when an authorized audit log confirms it.
  let endedByActor: SessionActorType | null = null;
  let endedByActorId: string | null = null;
  let endReason: string | null = booking.adminCancelNote || null;

  if (isEnded) {
    for (let i = orderedLogs.length - 1; i >= 0; i -= 1) {
      const log = orderedLogs[i];
      if (!END_EVENT_TYPES.has(log.eventType)) continue;
      const details = asObject(log.details);
      if (!endReason && typeof details.cancelReason === 'string' && details.cancelReason.trim()) {
        endReason = details.cancelReason.trim();
      }
      const confirmedActor =
        normalizeAuthorizedActor(details.endedByActorType) ||
        normalizeAuthorizedActor(log.actorType);
      if (confirmedActor) {
        endedByActor = confirmedActor;
        endedByActorId =
          (typeof details.endedByActorId === 'string' && details.endedByActorId.trim()) ||
          (typeof log.actorId === 'string' && log.actorId.trim()) ||
          null;
        break;
      }
    }
  }

  const venueSnap = asObject(booking.venueSnapshot);
  const candidateUpdatedMs = [
    asIso(booking.statusChangedAt),
    asIso(booking.updatedAt),
    orderedLogs.length > 0 ? asIso(orderedLogs[orderedLogs.length - 1].timestamp) : null,
  ]
    .filter((v): v is string => Boolean(v))
    .map((v) => new Date(v).getTime())
    .filter((n) => Number.isFinite(n));
  const lastUpdatedAt =
    candidateUpdatedMs.length > 0
      ? new Date(Math.max(...candidateUpdatedMs)).toISOString()
      : asIso(booking.createdAt) || new Date().toISOString();

  const timeline: SessionTimelineEntry[] | undefined = options.includeTimeline
    ? orderedLogs.map((log) => {
        const details = asObject(log.details);
        const actor =
          normalizeAuthorizedActor(details.endedByActorType) ||
          normalizeAuthorizedActor(log.actorType);
        const note =
          log.eventType === 'LIVE_LOCATION_PING'
            ? 'Live safety location update recorded (coordinates hidden by default)'
            : typeof details.cancelReason === 'string' && details.cancelReason.trim()
              ? details.cancelReason.trim()
              : typeof details.reason === 'string' && details.reason.trim()
                ? details.reason.trim()
                : null;
        return {
          id: log.id,
          timestamp: asIso(log.timestamp) || lastUpdatedAt,
          eventType: log.eventType,
          label: EVENT_LABELS[log.eventType] || log.eventType.replace(/_/g, ' '),
          actorType: actor || log.actorType || null,
          actorId:
            (actor && ((details.endedByActorId as string) || log.actorId)) ||
            (log.actorType === 'ADMIN' ? log.actorId : null),
          actorLabel: formatActorLabel(actor),
          note,
        };
      })
    : undefined;

  return {
    id: booking.id,
    bookingId: booking.id,
    bookingRef: booking.bookingRef || booking.id,
    sessionId: authoritativeSessionId,
    customerSessionId,
    companionSessionId,
    customer,
    companion,
    service: booking.activityLabel || 'Not recorded',
    venueName: booking.venue?.name || (venueSnap.name as string) || 'Not recorded',
    venueCity: (venueSnap.city as string) || null,
    status: booking.status,
    viewGroup: isActive ? 'ACTIVE' : isEnded ? 'ENDED' : 'PRE_START',
    sosTriggered: Boolean(booking.sosTriggered),
    scheduledStart: asIso(booking.startTime) || lastUpdatedAt,
    scheduledEnd: asIso(booking.endTime) || lastUpdatedAt,
    scheduledDurationMins: Number(booking.durationMins) || 0,
    actualStartTime,
    actualEndTime,
    actualDurationMins,
    lastUpdatedAt,
    endedBy: {
      actorType: endedByActor,
      actorId: endedByActorId,
      actorLabel: formatActorLabel(endedByActor),
      reason: endReason,
    },
    ...(timeline ? { timeline } : {}),
  };
}
