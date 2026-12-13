import type { SessionStreamEvent, SessionSummary } from './types';

export const ENDED_SESSION_STATUS_SET = new Set([
  'COMPLETED',
  'CUSTOMER_CANCELLED',
  'COMPANION_CANCELLED',
  'COMPANION_EARLY_END',
  'NO_SHOW_CUSTOMER',
  'NO_SHOW_COMPANION',
  'ADMIN_CANCELLED',
  'REJECTED_BY_COMPANION',
]);

export const ACTIVE_SESSION_STATUS_SET = new Set(['IN_PROGRESS', 'EXTENDED']);

export const STATUS_DISPLAY_LABELS: Record<string, string> = {
  ALL: 'All statuses',
  IN_PROGRESS: 'In Progress',
  EXTENDED: 'Extended',
  COMPLETED: 'Completed',
  CUSTOMER_CANCELLED: 'Cancelled by Customer',
  COMPANION_CANCELLED: 'Cancelled by Companion',
  COMPANION_EARLY_END: 'Ended Early by Companion',
  ADMIN_CANCELLED: 'Ended by Admin',
  NO_SHOW_CUSTOMER: 'Customer No-Show',
  NO_SHOW_COMPANION: 'Companion No-Show',
  REJECTED_BY_COMPANION: 'Declined',
};

export function formatSessionStatus(status: string): string {
  const clean = status?.trim().toUpperCase();
  return STATUS_DISPLAY_LABELS[clean] || clean || 'Unknown';
}

export function isEndedSessionStatus(status: string | null | undefined): boolean {
  if (!status) return false;
  return ENDED_SESSION_STATUS_SET.has(status.trim().toUpperCase());
}

export interface ParsedSseFrame {
  event: string;
  data: string;
  id?: string;
}

export function parseSseChunk(buffer: string): {
  frames: ParsedSseFrame[];
  remainder: string;
} {
  const normalized = buffer.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const remainder = blocks.pop() ?? '';
  const frames: ParsedSseFrame[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let eventName = 'message';
    let eventId: string | undefined;
    const dataLines: string[] = [];

    for (const line of block.split('\n')) {
      if (!line || line.startsWith(':')) continue;
      const colonIdx = line.indexOf(':');
      const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
      const rawValue = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
      const value = rawValue.startsWith(' ') ? rawValue.slice(1) : rawValue;

      if (field === 'event') {
        eventName = value || 'message';
      } else if (field === 'data') {
        dataLines.push(value);
      } else if (field === 'id') {
        eventId = value;
      }
    }

    if (dataLines.length > 0 || eventName !== 'message') {
      frames.push({
        event: eventName,
        data: dataLines.join('\n'),
        ...(eventId ? { id: eventId } : {}),
      });
    }
  }

  return { frames, remainder };
}

export function parseSessionStreamEvent(frame: ParsedSseFrame): SessionStreamEvent | null {
  if (!frame.data) return null;
  try {
    const parsed = JSON.parse(frame.data) as Partial<SessionStreamEvent>;
    if (
      typeof parsed?.eventId !== 'string' ||
      !parsed.eventId.trim() ||
      typeof parsed?.bookingId !== 'string' ||
      !parsed.bookingId.trim() ||
      typeof parsed?.status !== 'string' ||
      !parsed.status.trim() ||
      typeof parsed?.updatedAt !== 'string' ||
      !parsed.updatedAt.trim()
    ) {
      return null;
    }
    return {
      eventId: parsed.eventId.trim(),
      type: parsed.type || frame.event || 'session.updated',
      bookingId: parsed.bookingId.trim(),
      sessionId: typeof parsed.sessionId === 'string' ? parsed.sessionId.trim() : null,
      status: parsed.status.trim().toUpperCase(),
      cityId: typeof parsed.cityId === 'string' ? parsed.cityId : null,
      updatedAt: parsed.updatedAt,
      actorType: parsed.actorType ?? null,
      source: parsed.source ?? null,
    };
  } catch {
    return null;
  }
}

function toMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : null;
}

export class SessionStreamDeduplicator {
  private readonly seenIds = new Set<string>();
  private readonly seenOrder: string[] = [];
  private readonly maxSeenIds: number;
  private readonly latestState = new Map<
    string,
    { updatedAtMs: number; status: string; isEnded: boolean }
  >();

  constructor(maxSeenIds = 500) {
    this.maxSeenIds = maxSeenIds;
  }

  private rememberEventId(eventId: string) {
    if (this.seenIds.has(eventId)) return;
    this.seenIds.add(eventId);
    this.seenOrder.push(eventId);
    while (this.seenOrder.length > this.maxSeenIds) {
      const oldest = this.seenOrder.shift();
      if (oldest) this.seenIds.delete(oldest);
    }
  }

  acceptEvent(event: SessionStreamEvent): boolean {
    if (this.seenIds.has(event.eventId)) {
      return false;
    }

    const incomingMs = toMs(event.updatedAt);
    if (incomingMs === null) {
      return false;
    }

    const prev = this.latestState.get(event.bookingId);
    const incomingEnded = isEndedSessionStatus(event.status) || event.type === 'session.ended';

    if (prev) {
      if (prev.isEnded && !incomingEnded) {
        return false;
      }
      if (incomingMs < prev.updatedAtMs && !(incomingEnded && !prev.isEnded)) {
        return false;
      }
    }

    this.rememberEventId(event.eventId);
    this.latestState.set(event.bookingId, {
      updatedAtMs: Math.max(prev?.updatedAtMs ?? 0, incomingMs),
      status: event.status,
      isEnded: prev?.isEnded || incomingEnded,
    });
    return true;
  }

  observeSessions(items: SessionSummary[]): SessionSummary[] {
    return items.map((item) => {
      const key = item.bookingId || item.id;
      const incomingMs = toMs(item.lastUpdatedAt) ?? 0;
      const incomingEnded = item.viewGroup === 'ENDED' || isEndedSessionStatus(item.status);
      const prev = this.latestState.get(key);

      if (!prev) {
        this.latestState.set(key, {
          updatedAtMs: incomingMs,
          status: item.status,
          isEnded: incomingEnded,
        });
        return item;
      }

      if (prev.isEnded && !incomingEnded && incomingMs <= prev.updatedAtMs) {
        return {
          ...item,
          status: prev.status,
          viewGroup: 'ENDED',
        };
      }

      this.latestState.set(key, {
        updatedAtMs: Math.max(prev.updatedAtMs, incomingMs),
        status: incomingMs >= prev.updatedAtMs ? item.status : prev.status,
        isEnded: prev.isEnded || incomingEnded,
      });
      return item;
    });
  }

  shouldAcceptDetailUpdate(incoming: SessionSummary, current?: SessionSummary | null): boolean {
    const key = incoming.bookingId || incoming.id;
    const incomingMs = toMs(incoming.lastUpdatedAt);
    const currentMs = toMs(current?.lastUpdatedAt);
    const prev = this.latestState.get(key);
    const incomingEnded = incoming.viewGroup === 'ENDED' || isEndedSessionStatus(incoming.status);
    const currentEnded =
      (current && (current.viewGroup === 'ENDED' || isEndedSessionStatus(current.status))) ||
      prev?.isEnded ||
      false;

    if (currentEnded && !incomingEnded) {
      return false;
    }
    if (incomingMs !== null && currentMs !== null && incomingMs < currentMs) {
      return false;
    }
    if (incomingMs !== null && prev && incomingMs < prev.updatedAtMs) {
      return false;
    }
    if (incomingMs !== null) {
      this.latestState.set(key, {
        updatedAtMs: incomingMs,
        status: incoming.status,
        isEnded: currentEnded || incomingEnded,
      });
    }
    return true;
  }
}

export function shouldTriggerReconnectRefresh(
  previous: 'connecting' | 'live' | 'reconnecting' | 'error',
  next: 'connecting' | 'live' | 'reconnecting' | 'error',
): boolean {
  return next === 'live' && (previous === 'reconnecting' || previous === 'error');
}
