import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { companionsApi } from '../api';
import { toast } from 'sonner';
import { CompanionListParams, CompanionRecord } from '../types';
import { getApiErrorMessage } from '@/lib/api/errorMessage';

function reportStatusResult(
  status: CompanionRecord['status'],
  result?: { syncStatus?: string; syncError?: string | null; message?: string },
) {
  if (!result?.syncStatus || result.syncStatus === 'SYNCED') {
    toast.success(result?.message || `Companion status updated to ${status}`);
    return;
  }
  toast.warning(
    result.message ||
      `Saved ${status} locally, but mobile sync is ${result.syncStatus}${result.syncError ? ` (${result.syncError})` : ''}.`,
  );
}

export const useCompanions = (params: CompanionListParams = {}) => {
  const queryClient = useQueryClient();
  const normalizedKey = {
    page: params.page ?? 1,
    pageSize: params.pageSize ?? 20,
    search: params.search?.trim() || '',
    status: params.status || '',
    verificationStatus: params.verificationStatus || '',
    presence: params.presence || '',
  };

  const companionsQuery = useQuery({
    queryKey: ['companions', 'list', normalizedKey],
    queryFn: () => companionsApi.getCompanions(params),
    placeholderData: (prev) => prev,
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: CompanionRecord['status'] }) =>
      companionsApi.updateStatus(id, status),
    onSuccess: (result, { status }) => {
      queryClient.invalidateQueries({ queryKey: ['companions'] });
      reportStatusResult(status, result);
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Could not update companion status.'));
    },
  });

  return {
    companions: companionsQuery.data?.data ?? [],
    meta: companionsQuery.data?.meta,
    isLoading: companionsQuery.isLoading,
    isFetching: companionsQuery.isFetching,
    isError: companionsQuery.isError,
    error: companionsQuery.error,
    refetch: companionsQuery.refetch,
    updateStatus: updateStatusMutation.mutate,
    updateStatusAsync: updateStatusMutation.mutateAsync,
    isUpdating: updateStatusMutation.isPending,
  };
};

export const useCompanionDetail = (id: string) => {
  const queryClient = useQueryClient();

  const companionQuery = useQuery({
    queryKey: ['companions', id],
    queryFn: () => companionsApi.getCompanionById(id),
  });

  const trustScoreHistoryQuery = useQuery({
    queryKey: ['companions', id, 'trust-score'],
    queryFn: () => companionsApi.getTrustScoreHistory(id),
  });

  const sessionHistoryQuery = useQuery({
    queryKey: ['companions', id, 'sessions'],
    queryFn: () => companionsApi.getSessionHistory(id),
  });

  const earningsQuery = useQuery({
    queryKey: ['companions', id, 'earnings'],
    queryFn: () => companionsApi.getEarningsBreakdown(id),
  });

  const updateStatusMutation = useMutation({
    mutationFn: (status: CompanionRecord['status']) => companionsApi.updateStatus(id, status),
    onSuccess: (result, status) => {
      queryClient.invalidateQueries({ queryKey: ['companions'] });
      reportStatusResult(status, result);
    },
    onError: (err) => {
      toast.error(getApiErrorMessage(err, 'Could not update companion status.'));
    },
  });

  return {
    companion: companionQuery.data,
    isLoading: companionQuery.isLoading,
    isError: companionQuery.isError,
    refetch: companionQuery.refetch,
    trustScoreHistory: trustScoreHistoryQuery.data,
    trustScoreLoading: trustScoreHistoryQuery.isLoading,
    trustScoreError: trustScoreHistoryQuery.isError,
    refetchTrustScore: trustScoreHistoryQuery.refetch,
    sessionHistory: sessionHistoryQuery.data,
    sessionsLoading: sessionHistoryQuery.isLoading,
    sessionsError: sessionHistoryQuery.isError,
    refetchSessions: sessionHistoryQuery.refetch,
    earnings: earningsQuery.data,
    earningsLoading: earningsQuery.isLoading,
    earningsError: earningsQuery.isError,
    refetchEarnings: earningsQuery.refetch,
    updateStatus: updateStatusMutation.mutate,
    isUpdating: updateStatusMutation.isPending,
    lastSyncResult: updateStatusMutation.data,
  };
};
