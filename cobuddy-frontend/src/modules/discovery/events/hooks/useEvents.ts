import { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { eventsApi } from '../api';
import { toast } from 'sonner';

export const useEvents = () => {
  const queryClient = useQueryClient();
  const activeToggles = useRef(new Set<string>());
  const [togglingEventIds, setTogglingEventIds] = useState<ReadonlySet<string>>(new Set());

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
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      toast.success('Event status toggled');
    },
    onSettled: (_result, _error, { id }) => {
      activeToggles.current.delete(id);
      setTogglingEventIds(new Set(activeToggles.current));
    },
  });

  return {
    events: query.data || [],
    isLoading: query.isLoading,
    createEvent: createMutation.mutateAsync,
    isCreating: createMutation.isPending,
    toggleEvent: (change: Parameters<typeof eventsApi.toggleEvent>[0]) => {
      // React may not render the pending state before the next click arrives.
      if (activeToggles.current.has(change.id)) return;
      activeToggles.current.add(change.id);
      setTogglingEventIds(new Set(activeToggles.current));
      toggleMutation.mutate(change);
    },
    togglingEventIds,
  };
};
