import { CustomerRecord, BookingHistoryEntry, TransactionEntry } from './types';
import axios from '@/lib/api/client';
import type { Paginated } from '@/types/pagination';

export interface CustomerListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: 'ACTIVE' | 'SUSPENDED' | 'BANNED';
  verificationStatus?: 'VERIFIED' | 'PENDING' | 'REJECTED';
}

const mapCustomer = (item: any): CustomerRecord => ({
  id: item.id,
  name: item.name,
  email: item.email || '',
  phone: item.phone,
  joinDate: item.joinDate || item.createdAt,
  verificationStatus: item.verificationStatus,
  totalBookings: item.totalBookings ?? 0,
  walletBalance: Number(item.walletBalance ?? 0),
  flags: item.flagsCount ?? 0,
  status: item.status,
});

export const customersApi = {
  getCustomers: async (
    paramsOrPage: number | CustomerListParams = {},
  ): Promise<Paginated<CustomerRecord>> => {
    const params: CustomerListParams =
      typeof paramsOrPage === 'number' ? { page: paramsOrPage } : paramsOrPage;
    const query: Record<string, string | number> = {
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 20,
    };
    if (params.search?.trim()) query.search = params.search.trim();
    if (params.status) query.status = params.status;
    if (params.verificationStatus) query.verificationStatus = params.verificationStatus;
    const res = await axios.get('/customers', { params: query });
    const items = res.data.data?.data ?? res.data.data ?? [];
    return { data: items.map(mapCustomer), meta: res.data.meta ?? res.data.data?.meta };
  },
  getCustomerById: async (id: string): Promise<CustomerRecord | undefined> => {
    const res = await axios.get(`/customers/${id}`);
    return mapCustomer(res.data.data);
  },
  updateStatus: async (
    id: string,
    status: CustomerRecord['status'],
  ): Promise<{ syncStatus?: string; syncError?: string | null; message?: string }> => {
    const res = await axios.patch(`/customers/${id}/status`, { status });
    const meta = res.data?.meta ?? {};
    return {
      syncStatus: meta.syncStatus ?? res.data?.syncStatus,
      syncError: meta.syncError ?? res.data?.syncError ?? null,
      message: res.data?.message,
    };
  },
  getBookingHistory: async (id: string, page = 1): Promise<Paginated<BookingHistoryEntry>> => {
    const res = await axios.get(`/customers/${id}/booking-history`, {
      params: { page, pageSize: 20 },
    });
    const items = res.data.data?.data ?? res.data.data ?? [];
    return {
      meta: res.data.meta,
      data: items.map((b: any) => ({
        id: b.id,
        date: b.startTime || b.createdAt,
        companionName: b.companion?.name ?? 'N/A',
        activity: b.activityLabel,
        venue: b.venueSnapshot?.name ?? b.venueId ?? '',
        status: b.status,
        amount: Number(b.bookingAmount ?? 0),
      })),
    };
  },
  getTransactionHistory: async (id: string, page = 1): Promise<Paginated<TransactionEntry>> => {
    const res = await axios.get(`/customers/${id}/transactions`, {
      params: { page, pageSize: 20 },
    });
    const items = res.data.data?.data ?? res.data.data ?? [];
    return {
      meta: res.data.meta,
      data: items.map((t: any) => ({
        id: t.id,
        date: t.createdAt,
        type: t.transactionType,
        category: t.category ?? null,
        amount: Number(t.amount ?? 0),
        balanceAfter:
          t.balanceAfter !== undefined && t.balanceAfter !== null ? Number(t.balanceAfter) : null,
        description: t.description,
        referenceId: t.referenceId ?? t.bookingId ?? t.metadata?.gatewayRefundId ?? null,
        auditNote: t.metadata?.manualAdjustment
          ? `Legacy manual adjustment by ${t.metadata.adjustedByName || 'admin'}`
          : t.metadata?.refundMethod
            ? `Refund via ${t.metadata.refundMethod}`
            : null,
      })),
    };
  },
};
