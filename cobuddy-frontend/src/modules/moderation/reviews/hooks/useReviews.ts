import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { reviewsApi } from '../api';
import { toast } from 'sonner';

import type { ReviewItem } from '../types';
export const useReviews = (page: number, status: ReviewItem['status'] | 'ALL') => {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ['reviews', page, status],
    queryFn: () => reviewsApi.getReviews(page, status),
    refetchOnMount: 'always',
  });

  const moderateMutation = useMutation({
    mutationFn: ({
      id,
      action,
      warning,
    }: {
      id: string;
      action: 'APPROVE' | 'REMOVE';
      warning?: string;
    }) => reviewsApi.moderateReview(id, action, warning),
    onError: () => {
      toast.error('Could not save. Check the latest review status.');
      void queryClient.invalidateQueries({ queryKey: ['reviews'] });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reviews'] });
      toast.success('Saved in Admin');
    },
  });

  return {
    ...query,
    reviews: query.data?.items || [],
    pages: query.data?.pages ?? 1,
    saving: moderateMutation.isPending,
    isLoading: query.isLoading,
    moderateReview: moderateMutation.mutate,
  };
};
