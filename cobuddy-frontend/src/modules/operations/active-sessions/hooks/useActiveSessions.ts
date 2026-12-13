'use client';

import { useCallback, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { endSession, getSessionDetails, getSessions } from '../api';
import type { SessionDetails, SessionsFilterParams, SessionsListResponse } from '../types';
import { useSessionStream } from './useSessionStream';

export const SESSIONS_QUERY_KEY = ['operations', 'sessions'] as const;
export const SESSION_DETAIL_QUERY_KEY = ['operations', 'session-detail'] as const;

export function useActiveSessions(
  filters: SessionsFilterParams,
  selectedSessionId: string | null,
  options: { enabled?: boolean } = {},
) {
  const enabled = options.enabled ?? true;
  const queryClient = useQueryClient();

  const handleStreamEvent = useCallback(
    (_event: unknown) => {
      void queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: SESSION_DETAIL_QUERY_KEY });
    },
    [queryClient],
  );

  const handleReconnect = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: SESSION_DETAIL_QUERY_KEY });
  }, [queryClient]);

  const { deduplicator, connectionState, lastUpdatedAt, setLastUpdatedAt, staleWarning } =
    useSessionStream({
      enabled,
      onEventAccepted: handleStreamEvent,
      onReconnect: handleReconnect,
    });

  const viewKey = filters.view ?? 'active';
  const statusKey = filters.status ?? 'ALL';
  const searchKey = filters.q?.trim() ?? '';

  const listQuery = useQuery<SessionsListResponse>({
    queryKey: [...SESSIONS_QUERY_KEY, viewKey, statusKey, searchKey],
    queryFn: async () => {
      const payload = await getSessions({
        view: viewKey,
        status: statusKey,
        q: searchKey,
      });
      const guarded = deduplicator.observeSessions(payload.items);
      const visibleItems =
        viewKey === 'active' ? guarded.filter((item) => item.viewGroup !== 'ENDED') : guarded;
      setLastUpdatedAt(payload.serverTime || new Date().toISOString());
      return {
        ...payload,
        items: visibleItems,
      };
    },
    enabled,
    refetchInterval: connectionState === 'live' ? 30_000 : 8_000,
    retry: 1,
  });

  const detailQuery = useQuery<SessionDetails>({
    queryKey: [...SESSION_DETAIL_QUERY_KEY, selectedSessionId],
    queryFn: async () => {
      const detail = await getSessionDetails(selectedSessionId!);
      const cached = queryClient.getQueryData<SessionDetails>([
        ...SESSION_DETAIL_QUERY_KEY,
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

  const refreshNow = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY }),
      selectedSessionId
        ? queryClient.invalidateQueries({
            queryKey: [...SESSION_DETAIL_QUERY_KEY, selectedSessionId],
          })
        : Promise.resolve(),
    ]);
  }, [queryClient, selectedSessionId]);

  const endSessionMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => endSession(id, reason),
    onSuccess: (updatedDetail) => {
      setLastUpdatedAt(updatedDetail.lastUpdatedAt || new Date().toISOString());
      queryClient.setQueryData(
        [...SESSION_DETAIL_QUERY_KEY, selectedSessionId],
        (prev: SessionDetails | undefined) => {
          if (prev && !deduplicator.shouldAcceptDetailUpdate(updatedDetail, prev)) {
            return prev;
          }
          return updatedDetail;
        },
      );
      void queryClient.invalidateQueries({ queryKey: SESSIONS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: SESSION_DETAIL_QUERY_KEY });
    },
  });

  return useMemo(
    () => ({
      sessions: listQuery.data?.items ?? [],
      counts: listQuery.data?.counts ?? { active: 0, ended: 0, sos: 0, total: 0 },
      isLoading: listQuery.isLoading,
      isFetching: listQuery.isFetching,
      isError: listQuery.isError,
      error: listQuery.error,
      selectedSession: detailQuery.data ?? null,
      isDetailLoading: detailQuery.isLoading,
      isDetailError: detailQuery.isError,
      detailError: detailQuery.error,
      connectionState,
      lastUpdatedAt,
      staleWarning,
      refreshNow,
      endSession: endSessionMutation.mutateAsync,
      isEndingSession: endSessionMutation.isPending,
    }),
    [
      listQuery.data,
      listQuery.isLoading,
      listQuery.isFetching,
      listQuery.isError,
      listQuery.error,
      detailQuery.data,
      detailQuery.isLoading,
      detailQuery.isError,
      detailQuery.error,
      connectionState,
      lastUpdatedAt,
      staleWarning,
      refreshNow,
      endSessionMutation.mutateAsync,
      endSessionMutation.isPending,
    ],
  );
}
