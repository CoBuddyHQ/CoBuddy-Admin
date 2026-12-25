import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CustomerListParams, customersApi } from '../api';
import { toast } from 'sonner';
import { CustomerRecord } from '../types';
import { useState } from 'react';
import { getApiErrorMessage } from '@/lib/api/errorMessage';

function reportCustomerStatusResult(
  status: CustomerRecord['status'],
  result?: { syncStatus?: string; syncError?: string | null; message?: string },
) {
  if (!result?.syncStatus || result.syncStatus === 'SYNCED') {
    toast.success(result?.message || `Customer status updated to ${status}`);
    return;
  }
  toast.warning(
    result.message ||
      `Saved ${status} locally, but mobile sync is ${result.syncStatus}${result.syncError ? ` (${result.syncError})` : ''}.`,
  );
}

export const useCustomers = (filters: Omit<CustomerListParams, 'page' | 'pageSize'> = {}) => {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const normalizedKey = {
    page,
    pageSize: 20,
    search: filters.search?.trim() || '',
    status: filters.status || '',
    verificationStatus: filters.verificationStatus || '',
  };

  const customersQuery = useQuery({
    queryKey: ['customers', 'list', normalizedKey],
    queryFn: () =>
      customersApi.getCustomers({
        page,
        pageSize: 20,
        search: filters.search,
        status: filters.status,
        verificationStatus: filters.verificationStatus,
      }),
    placeholderData: (prev) => prev,
  });

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: CustomerRecord['status'] }) =>
      customersApi.updateStatus(id, status),
    onSuccess: (result, { status }) => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      reportCustomerStatusResult(status, result);
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not update customer status.')),
  });

  return {
    customers: customersQuery.data?.data ?? [],
    meta: customersQuery.data?.meta,
    page,
    setPage,
    isError: customersQuery.isError,
    isFetching: customersQuery.isFetching,
    refetch: customersQuery.refetch,
    isLoading: customersQuery.isLoading,
    updateStatus: updateStatusMutation.mutate,
    isUpdating: updateStatusMutation.isPending,
  };
};

export const useCustomerDetail = (id: string) => {
  const queryClient = useQueryClient();
  const [bookingPage, setBookingPage] = useState(1);
  const [transactionPage, setTransactionPage] = useState(1);

  const customerQuery = useQuery({
    queryKey: ['customers', id],
    queryFn: () => customersApi.getCustomerById(id),
  });

  const bookingHistoryQuery = useQuery({
    queryKey: ['customers', id, 'bookings', bookingPage],
    queryFn: () => customersApi.getBookingHistory(id, bookingPage),
  });

  const transactionHistoryQuery = useQuery({
    queryKey: ['customers', id, 'transactions', transactionPage],
    queryFn: () => customersApi.getTransactionHistory(id, transactionPage),
  });

  const updateStatusMutation = useMutation({
    mutationFn: (status: CustomerRecord['status']) => customersApi.updateStatus(id, status),
    onSuccess: (result, status) => {
      queryClient.invalidateQueries({ queryKey: ['customers'] });
      reportCustomerStatusResult(status, result);
    },
    onError: (err) => toast.error(getApiErrorMessage(err, 'Could not update customer status.')),
  });

  return {
    customer: customerQuery.data,
    isError: customerQuery.isError,
    refetch: customerQuery.refetch,
    bookingHistory: bookingHistoryQuery.data?.data,
    transactionHistory: transactionHistoryQuery.data?.data,
    bookingMeta: bookingHistoryQuery.data?.meta,
    bookingPage,
    setBookingPage,
    transactionMeta: transactionHistoryQuery.data?.meta,
    transactionPage,
    setTransactionPage,
    historyPending: bookingHistoryQuery.isFetching || transactionHistoryQuery.isFetching,
    historyError: bookingHistoryQuery.isError || transactionHistoryQuery.isError,
    retryHistory: () => {
      void bookingHistoryQuery.refetch();
      void transactionHistoryQuery.refetch();
    },
    isLoading: customerQuery.isLoading,
    updateStatus: updateStatusMutation.mutate,
  };
};
