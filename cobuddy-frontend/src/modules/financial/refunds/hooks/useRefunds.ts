import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { refundsApi } from '../api';
import { toast } from 'sonner';

import { BookingSettings } from '../types';
import { useState } from 'react';

export const useRefunds = () => {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['refunds', page],
    queryFn: () => refundsApi.getRefunds(page),
  });
  const settingsQuery = useQuery({
    queryKey: ['booking-settings'],
    queryFn: refundsApi.getSettings,
  });

  const processMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'APPROVE' | 'REJECT' | 'PROCESS' }) =>
      refundsApi.processRefund(id, action),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['refunds'] });
      if (variables.action === 'APPROVE') {
        toast.success('Refund approved (not yet settled with payment provider)');
      } else if (variables.action === 'REJECT') {
        toast.success('Refund request rejected');
      } else {
        toast.success('Refund settlement requested');
      }
    },
    onError: (err: any) => {
      const apiMsg = err?.response?.data?.message;
      const message = Array.isArray(apiMsg)
        ? apiMsg.join('. ')
        : apiMsg || err?.message || 'Refund action failed';
      toast.error(String(message));
    },
  });

  const updateSettingsMutation = useMutation({
    mutationFn: (settings: BookingSettings) => refundsApi.updateSettings(settings),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['booking-settings'] });
      toast.success('Settings updated');
    },
  });

  return {
    refunds: query.data?.data || [],
    meta: query.data?.meta,
    page,
    setPage,
    isError: query.isError,
    refetch: query.refetch,
    settings: settingsQuery.data,
    isLoading: query.isLoading || settingsQuery.isLoading,
    processRefund: processMutation.mutate,
    updateSettings: updateSettingsMutation.mutate,
    isUpdatingSettings: updateSettingsMutation.isPending,
  };
};
