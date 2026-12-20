import { ReportSummary, ReportDetail } from './types';
import axios from '@/lib/api/client';

const mapReport = (item: any): ReportSummary => ({
  id: item.id,
  reportRef: item.reportRef,
  reporterId: item.reporterId,
  reporterName: item.reporterName,
  reportedUserId: item.reportedUserId,
  reportedUserName: item.reportedUserName,
  reportedUserBanStatus: item.reportedUserBanStatus,
  category: item.categoryCode,
  status: item.status,
  timestamp: item.createdAt,
  bookingId: item.bookingId,
  assignedTo: item.assignedTo?.name,
});

export const reportApi = {
  getReports: async (page = 1, status?: string) => {
    const res = await axios.get('/moderation/reports', {
      params: { page, pageSize: status === undefined ? 100 : 20, status: status || undefined },
    });
    if (!Array.isArray(res.data.data) || !Number.isInteger(res.data.meta?.totalPages))
      throw new Error('Invalid reports response');
    return {
      items: res.data.data.map(mapReport) as ReportSummary[],
      pages: Math.max(1, res.data.meta.totalPages),
    };
  },
  getDetail: async (id: string): Promise<ReportDetail> => {
    const res = await axios.get(`/moderation/reports/${id}`);
    const item = res.data.data;
    return {
      ...mapReport(item),
      description: item.description,
      evidenceUrls: item.evidenceUrls ?? [],
      investigatorNotes: Array.isArray(item.notes)
        ? item.notes.map((n: any) => ({ timestamp: n.at, note: n.note, author: n.by }))
        : [],
    };
  },
  updateStatus: async (
    id: string,
    status: ReportSummary['status'],
    note?: string,
  ): Promise<void> => {
    await axios.patch(`/moderation/reports/${id}/status`, { status, note });
  },
  assignToMe: async (id: string): Promise<void> => {
    await axios.post(`/moderation/reports/${id}/assign-me`);
  },
};
