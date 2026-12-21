import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { appealsApi } from '../api';
export function useAppeals(page: number, status: string) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['appeals', page, status],
    queryFn: () => appealsApi.getAppeals(page, status),
  });
  const mutation = useMutation({
    mutationFn: appealsApi.resolveAppeal,
    onSuccess: (synced, input) => {
      if (input.status === 'APPROVED' && !synced)
        toast.warning('Saved in Admin. Mobile ban removal unconfirmed.');
      else toast.success('Appeal decision saved');
    },
    onError: () =>
      toast.error('Could not save. Check the latest appeal and any other active bans.'),
    onSettled: async () => {
      await Promise.all(
        ['appeals', 'bans', 'reports', 'report', 'customers', 'companions'].map((key) =>
          client.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  return {
    ...query,
    appeals: query.data?.items ?? [],
    pages: query.data?.pages ?? 1,
    resolve: mutation.mutate,
    saving: mutation.isPending,
  };
}
