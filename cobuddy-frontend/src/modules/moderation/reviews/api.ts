import { ReviewItem } from './types';
import axios from '@/lib/api/client';

const mapReview = (item: any): ReviewItem => ({
  id: item.id,
  reviewerId: item.byCustomerId || item.byCompanionId,
  revieweeId: item.toCompanionId || item.toCustomerId,
  rating: item.rating,
  text: item.text ?? '',
  tags: item.tagCodes ?? [],
  flagReason: item.moderationNote,
  timestamp: item.createdAt,
  status: item.moderationStatus,
});

export const reviewsApi = {
  getReviews: async (page: number, status: ReviewItem['status'] | 'ALL') => {
    const res = await axios.get('/moderation/reviews', {
      params: { page, pageSize: 20, status: status === 'ALL' ? undefined : status },
    });
    if (!Array.isArray(res.data.data) || !Number.isInteger(res.data.meta?.totalPages))
      throw new Error('Invalid reviews response');
    return {
      items: res.data.data.map(mapReview) as ReviewItem[],
      pages: Math.max(1, res.data.meta.totalPages),
    };
  },
  moderateReview: async (
    id: string,
    action: 'APPROVE' | 'REMOVE',
    warning?: string,
  ): Promise<void> => {
    if (action === 'APPROVE') {
      await axios.post(`/moderation/reviews/${encodeURIComponent(id)}/approve`);
    } else {
      await axios.post(`/moderation/reviews/${encodeURIComponent(id)}/remove`, {
        reason: warning?.trim(),
      });
    }
  },
};
