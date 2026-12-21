import type { AppealItem, Decision } from './types';
import axios from '@/lib/api/client';
export const appealsApi = {
  async getAppeals(page: number, status: string) {
    const { data } = await axios.get('/moderation/appeals', {
      params: { page, pageSize: 20, status: status || undefined },
    });
    if (!Array.isArray(data.data) || !Number.isInteger(data.meta?.totalPages))
      throw new Error('Invalid appeals response');
    return { items: data.data as AppealItem[], pages: Math.max(1, data.meta.totalPages) };
  },
  async resolveAppeal({ id, ...decision }: Decision) {
    const { data } = await axios.patch(
      '/moderation/appeals/' + encodeURIComponent(id) + '/status',
      decision,
    );
    if (data.data?.id !== id || data.data.status !== decision.status)
      throw new Error('Unconfirmed decision');
    return data.meta?.downstreamSynced === true;
  },
};
