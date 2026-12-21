import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { reportApi } from '../api';
import { toast } from 'sonner';

export const useReports = (page = 1, status?: string) => {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['reports', page, status],
    queryFn: () => reportApi.getReports(page, status),
  });

  const assignMutation = useMutation({
    mutationFn: ({ id }: { id: string }) => reportApi.assignToMe(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      toast.success('Report assigned to you');
    },
  });

  return {
    ...query,
    reports: query.data?.items || [],
    pages: query.data?.pages ?? 1,
    isLoading: query.isLoading,
    assignToMe: assignMutation.mutate,
  };
};

export const useReportDetail = (id: string) => {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['report', id],
    queryFn: () => reportApi.getDetail(id),
  });

  const updateMutation = useMutation({
    mutationFn: ({ status, note }: { status: any; note?: string }) =>
      reportApi.updateStatus(id, status, note),
    onError: () => toast.error('Could not update the report. Please retry.'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['report', id] });
      toast.success('Report updated successfully');
    },
  });

  const assignMutation = useMutation({
    mutationFn: ({ id }: { id: string }) => reportApi.assignToMe(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reports'] });
      queryClient.invalidateQueries({ queryKey: ['report', id] });
      toast.success('Report assigned to you');
    },
  });

  return {
    ...query,
    detail: query.data,
    isLoading: query.isLoading,
    updateStatus: updateMutation.mutateAsync,
    isUpdating: updateMutation.isPending,
    assignToMe: assignMutation.mutate,
  };
};
