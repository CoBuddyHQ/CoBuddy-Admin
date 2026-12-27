import apiClient from '@/lib/api/client';
import type { SessionSummary } from '@/modules/operations/active-sessions/types';
import type { LiveSession } from './types';

function isValidLiveCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    Math.abs(lat) <= 90 &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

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
    return { active: false, label: 'Telemetry stale' };
  }
  if (liveLocation.status === 'ACTIVE' || liveLocation.active === true) {
    return { active: true, label: 'Telemetry active' };
  }
  if (liveLocation.consentGranted === true) {
    return { active: false, label: 'Awaiting first GPS fix' };
  }
  return { active: false, label: 'Not shared' };
}

function extractVenueLocation(booking: Record<string, any>): { lat: number; lng: number } | null {
  const live = booking.liveLocation;
  const liveValid =
    Boolean(live?.active) &&
    Boolean(live?.consentGranted) &&
    isValidLiveCoord(live?.latitude ?? live?.lat, live?.longitude ?? live?.lng);
  if (liveValid) {
    return { lat: Number(live.latitude ?? live.lat), lng: Number(live.longitude ?? live.lng) };
  }
  const venue = booking.venue;
  const snapshot = booking.venueSnapshot;
  const vLat = venue?.lat ?? venue?.latitude ?? snapshot?.lat ?? snapshot?.latitude;
  const vLng = venue?.lng ?? venue?.longitude ?? snapshot?.lng ?? snapshot?.longitude;
  if (isValidLiveCoord(vLat, vLng)) {
    return { lat: Number(vLat), lng: Number(vLng) };
  }
  return null;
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
