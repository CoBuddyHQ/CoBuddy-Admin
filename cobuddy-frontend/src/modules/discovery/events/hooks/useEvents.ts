import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { eventsApi } from '../api';
import { toast } from 'sonner';

export const useEvents = () => {
  const queryClient = useQueryClient();

  const query = useQuery({
    throwOnError: true,
    meta: { workflow: true },
    queryKey: ['events'],
    queryFn: eventsApi.getEvents,
  });

  const createMutation = useMutation({
    meta: { workflow: true },
    mutationFn: eventsApi.createEvent,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      toast.success('Event created');
    },
  });

  const toggleMutation = useMutation({
    meta: { workflow: true },
    mutationFn: eventsApi.toggleEvent,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['events'] });
      toast.success('Event status toggled');
    },
  });

  return {
    events: query.data || [],
    isLoading: query.isLoading,
    createEvent: createMutation.mutateAsync,
    isCreating: createMutation.isPending,
    toggleEvent: toggleMutation.mutate,
    isToggling: toggleMutation.isPending,
    togglingEventId: toggleMutation.isPending ? (toggleMutation.variables?.id ?? null) : null,
  };
};
