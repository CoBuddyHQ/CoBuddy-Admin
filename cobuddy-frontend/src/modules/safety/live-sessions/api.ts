import apiClient from '@/lib/api/client';
import type { SessionSummary } from '@/modules/operations/active-sessions/types';
import type { LiveSession } from './types';

function resolveTelemetryLabel(liveLocation: Record<string, any> | null | undefined): {
  active: boolean;
  label: string;
} {
  if (!liveLocation) {
    return { active: false, label: 'Not shared' };
  }
  if (liveLocation.status === 'STOPPED' || liveLocation.active === false) {
    return { active: false, label: 'Telemetry stopped' };
  }
  if (liveLocation.status === 'STALE' || liveLocation.isStale === true) {
    return { active: true, label: 'Telemetry stale' };
  }
  if (
    liveLocation.status === 'ACTIVE' ||
    liveLocation.active === true ||
    liveLocation.consentGranted === true
  ) {
    return { active: true, label: 'Telemetry active' };
  }
  return { active: false, label: 'Not shared' };
}

function extractVenueLocation(booking: Record<string, any>): { lat: number; lng: number } | null {
  const venue = booking.venue;
  const live = booking.liveLocation;
  const latRaw = live?.latitude ?? live?.lat ?? venue?.lat ?? venue?.latitude ?? null;
  const lngRaw = live?.longitude ?? live?.lng ?? venue?.lng ?? venue?.longitude ?? null;
  const lat = typeof latRaw === 'number' && Number.isFinite(latRaw) ? latRaw : null;
  const lng = typeof lngRaw === 'number' && Number.isFinite(lngRaw) ? lngRaw : null;
  if (lat === null || lng === null) return null;
  return { lat, lng };
}

export async function getLiveSessions(): Promise<LiveSession[]> {
  const response = await apiClient.get<{ data: Array<Record<string, any>> }>(
    '/safety/live-sessions',
  );
  const bookings = response.data.data ?? [];

  return bookings.map((booking) => {
    const summary = booking.sessionSummary as SessionSummary | undefined;
    const telemetry = resolveTelemetryLabel(booking.liveLocation);

    return {
      id: booking.id,
      bookingRef: summary?.bookingRef ?? booking.bookingRef ?? booking.id,
      sessionId: summary?.sessionId ?? booking.sessionId ?? null,
      customerId: summary?.customer?.id ?? booking.customer?.id ?? '',
      customerName:
        summary?.customer?.name ?? booking.customer?.name ?? 'Customer name unavailable',
      companionId: summary?.companion?.id ?? booking.companion?.id ?? '',
      companionName:
        summary?.companion?.name ?? booking.companion?.name ?? 'Companion name unavailable',
      service: summary?.service ?? booking.activityLabel ?? 'Not recorded',
      venueName: summary?.venueName ?? booking.venue?.name ?? 'Not recorded',
      venueCity: summary?.venueCity ?? null,
      venueLocation: extractVenueLocation(booking),
      checkInStatus: booking.checkInStatus ?? null,
      status: summary?.status ?? booking.status,
      sosTriggered: Boolean(summary?.sosTriggered ?? booking.sosTriggered),
      startTime: summary?.scheduledStart ?? booking.startTime,
      endTime: summary?.scheduledEnd ?? booking.endTime,
      actualStartTime: summary?.actualStartTime ?? null,
      lastUpdatedAt: summary?.lastUpdatedAt ?? booking.statusChangedAt ?? booking.updatedAt,
      telemetryActive: telemetry.active,
      telemetryStatusLabel: telemetry.label,
      sessionSummary: summary,
    };
  });
}

export async function flagLiveSession(bookingId: string) {
  const response = await apiClient.post(`/safety/live-sessions/${bookingId}/safety-check`);
  return response.data.data;
}

export async function resolveLiveSessionSos(bookingId: string) {
  const response = await apiClient.post(`/safety/live-sessions/${bookingId}/resolve-sos`);
  return response.data.data;
}

export const liveSessionsApi = {
  getLiveSessions,
  flagLiveSession,
  resolveLiveSessionSos,
};
