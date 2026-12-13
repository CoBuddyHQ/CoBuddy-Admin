import apiClient from '@/lib/api/client';
import type {
  ActiveSession,
  SessionDetails,
  SessionsFilterParams,
  SessionsListResponse,
  SessionSummary,
} from './types';

function resolveApiBaseUrl(): string {
  const configured = apiClient.defaults.baseURL || process.env.NEXT_PUBLIC_API_URL || '';
  if (configured.trim()) {
    return configured.trim().replace(/\/+$/, '');
  }
  return 'http://localhost:4400/api';
}

export function getSessionsStreamUrl(): string {
  return `${resolveApiBaseUrl()}/operations/sessions/stream`;
}

export async function getSessions(
  params: SessionsFilterParams = {},
): Promise<SessionsListResponse> {
  const response = await apiClient.get<{ data: SessionsListResponse }>('/operations/sessions', {
    params: {
      view: params.view ?? 'active',
      ...(params.status && params.status !== 'ALL' ? { status: params.status } : {}),
      ...(params.q?.trim() ? { q: params.q.trim() } : {}),
    },
  });
  return response.data.data;
}

export async function getSessionDetails(id: string): Promise<SessionDetails> {
  const response = await apiClient.get<{ data: SessionDetails }>(
    `/operations/sessions/${encodeURIComponent(id)}`,
  );
  return response.data.data;
}

export async function endSession(id: string, reason: string): Promise<SessionDetails> {
  const response = await apiClient.post<{ data: SessionDetails }>(
    `/operations/sessions/${encodeURIComponent(id)}/end`,
    { reason: reason.trim() },
  );
  return response.data.data;
}

export async function refreshAdminSessionToken(): Promise<string | null> {
  await apiClient.get('/auth/me');
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('admin_token');
}

export async function getActiveSessions(): Promise<ActiveSession[]> {
  const response = await apiClient.get<{ data: Array<Record<string, any>> }>(
    '/operations/active-sessions',
  );
  const bookings = response.data.data ?? [];
  return bookings.map((booking) => {
    const summary = booking.sessionSummary as SessionSummary | undefined;
    return {
      id: booking.id,
      sessionId: summary?.sessionId ?? booking.sessionId ?? null,
      bookingRef: summary?.bookingRef ?? booking.bookingRef ?? booking.id,
      customerName:
        summary?.customer?.name ?? booking.customer?.name ?? 'Customer name unavailable',
      companionName:
        summary?.companion?.name ?? booking.companion?.name ?? 'Companion name unavailable',
      venueName: summary?.venueName ?? booking.venue?.name ?? 'Not recorded',
      status: summary?.status ?? booking.status,
      startedAt: summary?.actualStartTime ?? null,
      lastUpdatedAt: summary?.lastUpdatedAt ?? booking.statusChangedAt ?? booking.updatedAt,
      durationMins: summary?.scheduledDurationMins ?? booking.durationMins ?? 0,
      sosTriggered: Boolean(summary?.sosTriggered ?? booking.sosTriggered),
    };
  });
}
