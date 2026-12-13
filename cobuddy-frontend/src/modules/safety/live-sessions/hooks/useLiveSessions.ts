'use client';

import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { endSession, getSessionDetails } from '@/modules/operations/active-sessions/api';
import { useSessionStream } from '@/modules/operations/active-sessions/hooks/useSessionStream';
import { isEndedSessionStatus } from '@/modules/operations/active-sessions/session-realtime';
import type { SessionDetails } from '@/modules/operations/active-sessions/types';
import { toast } from 'sonner';
import { flagLiveSession, getLiveSessions, resolveLiveSessionSos } from '../api';
import type { LiveSession } from '../types';

const LIVE_SESSIONS_KEY = ['safety', 'live-sessions'] as const;
const LIVE_SESSION_DETAIL_KEY = ['safety', 'live-session-detail'] as const;

export function useLiveSessions(
  selectedSessionId: string | null = null,
  options: { enabled?: boolean } = {},
) {
  const enabled = options.enabled ?? true;
  const queryClient = useQueryClient();

  const invalidateAll = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: LIVE_SESSIONS_KEY });
    void queryClient.invalidateQueries({ queryKey: LIVE_SESSION_DETAIL_KEY });
  }, [queryClient]);

  const { deduplicator, connectionState, lastUpdatedAt, setLastUpdatedAt, staleWarning } =
    useSessionStream({
      enabled,
      onEventAccepted: invalidateAll,
      onReconnect: invalidateAll,
    });

  const query = useQuery<LiveSession[]>({
    queryKey: LIVE_SESSIONS_KEY,
    queryFn: async () => {
      const rows = await getLiveSessions();
      const filtered = rows.filter((row) => !isEndedSessionStatus(row.status));
      const summaries = filtered
        .map((r) => r.sessionSummary)
        .filter((s): s is NonNullable<typeof s> => Boolean(s));
      const guardedSummaries = new Map(
        deduplicator.observeSessions(summaries).map((s) => [s.bookingId, s]),
      );
      setLastUpdatedAt(new Date().toISOString());
      return filtered.filter((row) => {
        const protectedSummary = guardedSummaries.get(row.id);
        return !protectedSummary || protectedSummary.viewGroup !== 'ENDED';
      });
    },
    enabled,
    refetchInterval: connectionState === 'live' ? 30_000 : 8_000,
    retry: 1,
  });

  const detailQuery = useQuery<SessionDetails>({
    queryKey: [...LIVE_SESSION_DETAIL_KEY, selectedSessionId],
    queryFn: async () => {
      const detail = await getSessionDetails(selectedSessionId!);
      const cached = queryClient.getQueryData<SessionDetails>([
        ...LIVE_SESSION_DETAIL_KEY,
        selectedSessionId,
      ]);
      if (cached && !deduplicator.shouldAcceptDetailUpdate(detail, cached)) {
        return cached;
      }
      setLastUpdatedAt(detail.lastUpdatedAt || new Date().toISOString());
      return detail;
    },
    enabled: enabled && Boolean(selectedSessionId),
    refetchInterval:
      enabled && selectedSessionId ? (connectionState === 'live' ? 30_000 : 8_000) : false,
    retry: 1,
  });

  const flagMutation = useMutation({
    mutationFn: (bookingId: string) => flagLiveSession(bookingId),
    onSuccess: () => {
      toast.success('Safety check triggered and audit logged');
      invalidateAll();
    },
    onError: () => {
      toast.error('Failed to trigger safety check');
    },
  });

  const resolveSosMutation = useMutation({
    mutationFn: (bookingId: string) => resolveLiveSessionSos(bookingId),
    onSuccess: () => {
      toast.success('SOS Alert marked resolved in session log');
      invalidateAll();
    },
    onError: () => {
      toast.error('Failed to resolve SOS');
    },
  });

  const endSessionMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => endSession(id, reason),
    onSuccess: () => {
      toast.success('Session ended by Admin');
      invalidateAll();
    },
  });

  return useMemo(
    () => ({
      sessions: query.data ?? [],
      isLoading: query.isLoading,
      isError: query.isError,
      error: query.error,
      refetch: query.refetch,
      selectedSession: detailQuery.data ?? null,
      isDetailLoading: detailQuery.isLoading,
      isDetailError: detailQuery.isError,
      detailError: detailQuery.error,
      connectionState,
      lastUpdatedAt,
      staleWarning,
      flagSession: flagMutation.mutate,
      isFlagging: flagMutation.isPending,
      resolveSos: resolveSosMutation.mutate,
      isResolvingSos: resolveSosMutation.isPending,
      endSession: endSessionMutation.mutateAsync,
      isEndingSession: endSessionMutation.isPending,
    }),
    [
      query.data,
      query.isLoading,
      query.isError,
      query.error,
      query.refetch,
      detailQuery.data,
      detailQuery.isLoading,
      detailQuery.isError,
      detailQuery.error,
      connectionState,
      lastUpdatedAt,
      staleWarning,
      flagMutation.mutate,
      flagMutation.isPending,
      resolveSosMutation.mutate,
      resolveSosMutation.isPending,
      endSessionMutation.mutateAsync,
      endSessionMutation.isPending,
    ],
  );
}
