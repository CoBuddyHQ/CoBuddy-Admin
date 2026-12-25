import {
  CompanionListParams,
  CompanionRecord,
  EarningsBreakdown,
  EffectivePresence,
  SessionHistoryEntry,
  StatusUpdateResult,
  TrustScoreHistoryEntry,
} from './types';
import type { Paginated } from '@/types/pagination';
import axios from '@/lib/api/client';

const STALE_MS = 30 * 60 * 1000;

function formatCityName(city: any): string | null {
  if (!city?.name) return null;
  if (typeof city.name === 'string') return city.name;
  return city.name.en || Object.values(city.name)[0] || null;
}

function derivePresence(item: any): {
  effectivePresence: EffectivePresence;
  isPresenceStale: boolean;
  lastSeenAt: string | null;
} {
  if (item.effectivePresence) {
    return {
      effectivePresence: item.effectivePresence,
      isPresenceStale: Boolean(item.isPresenceStale),
      lastSeenAt: item.lastSeenAt ?? item.presenceUpdatedAt ?? item.lastActiveAt ?? null,
    };
  }
  const rawTs = item.presenceUpdatedAt ?? item.lastActiveAt ?? null;
  const parsedMs = rawTs ? new Date(rawTs).getTime() : Number.NaN;
  const hasTs = Number.isFinite(parsedMs);
  const lastSeenAt = hasTs ? new Date(parsedMs).toISOString() : null;
  if (!hasTs && item.isOnline !== true && item.isOnline !== false) {
    return { effectivePresence: 'UNKNOWN', isPresenceStale: false, lastSeenAt: null };
  }
  const isStale = hasTs ? Date.now() - parsedMs > STALE_MS : false;
  if (item.isOnline === true) {
    if (isStale) return { effectivePresence: 'STALE', isPresenceStale: true, lastSeenAt };
    return {
      effectivePresence: item.isAvailable ? 'AVAILABLE' : 'ONLINE_UNAVAILABLE',
      isPresenceStale: false,
      lastSeenAt,
    };
  }
  return {
    effectivePresence: hasTs ? 'OFFLINE' : 'UNKNOWN',
    isPresenceStale: isStale,
    lastSeenAt,
  };
}

const mapCompanion = (item: any): CompanionRecord => {
  const presence = derivePresence(item);
  return {
    id: item.id,
    name: item.name,
    email: item.email || '',
    phone: item.phone,
    cityName: formatCityName(item.city),
    joinDate: item.joinDate || item.createdAt,
    verificationStatus: item.verificationStatus,
    trustScore: item.trustScore ?? 0,
    totalEarnings: Number(item.totalEarnings ?? 0),
    totalSessions: item.totalSessions ?? 0,
    status: item.status,
    isOnline: Boolean(item.isOnline),
    isAvailable: Boolean(item.isAvailable),
    presenceReason: item.presenceReason ?? null,
    presenceUpdatedAt: item.presenceUpdatedAt ?? null,
    lastActiveAt: item.lastActiveAt ?? null,
    lastSeenAt: presence.lastSeenAt,
    effectivePresence: presence.effectivePresence,
    isPresenceStale: presence.isPresenceStale,
  };
};

export const companionsApi = {
  getCompanions: async (params: CompanionListParams = {}): Promise<Paginated<CompanionRecord>> => {
    const query: Record<string, string | number> = {
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 20,
    };
    if (params.search?.trim()) query.search = params.search.trim();
    if (params.status) query.status = params.status;
    if (params.verificationStatus) query.verificationStatus = params.verificationStatus;
    if (params.presence) query.presence = params.presence;
    const res = await axios.get('/companions', { params: query });
    const items = res.data.data?.data ?? res.data.data ?? [];
    return {
      data: items.map(mapCompanion),
      meta: res.data.meta ?? res.data.data?.meta,
    };
  },
  getCompanionById: async (id: string): Promise<CompanionRecord | undefined> => {
    const res = await axios.get(`/companions/${id}`);
    return mapCompanion(res.data.data);
  },
  updateStatus: async (
    id: string,
    status: CompanionRecord['status'],
  ): Promise<StatusUpdateResult> => {
    const res = await axios.patch(`/companions/${id}/status`, { status });
    const meta = res.data?.meta ?? {};
    return {
      syncStatus: meta.syncStatus ?? res.data?.syncStatus,
      syncError: meta.syncError ?? res.data?.syncError ?? null,
      outboxId: meta.outboxId ?? res.data?.outboxId ?? null,
      message: res.data?.message,
    };
  },
  getTrustScoreHistory: async (id: string): Promise<TrustScoreHistoryEntry[]> => {
    const res = await axios.get(`/companions/${id}/trust-score-history`);
    const items = res.data.data?.data ?? res.data.data ?? [];
    return items.map((e: any) => ({
      id: e.id,
      date: e.date || e.createdAt,
      oldScore: e.oldScore,
      newScore: e.newScore,
      reason: e.reason,
    }));
  },
  getSessionHistory: async (id: string): Promise<SessionHistoryEntry[]> => {
    const res = await axios.get(`/companions/${id}/session-history`, {
      params: { page: 1, pageSize: 50 },
    });
    const items = res.data.data?.data ?? res.data.data ?? [];
    return items.map((s: any) => ({
      id: s.id,
      date: s.startTime || s.createdAt,
      customerName: s.customer?.name ?? 'N/A',
      activity: s.activityLabel,
      durationMins: s.durationMins,
      earnings: Number(s.companionNetAmount ?? 0),
    }));
  },
  getEarningsBreakdown: async (id: string): Promise<EarningsBreakdown> => {
    const res = await axios.get(`/companions/${id}/earnings-breakdown`);
    const d = res.data.data ?? {};
    return {
      baseEarnings: Number(d.totalEarnings ?? d.baseEarnings ?? 0),
      bonusEarnings: Number(d.bonusEarnings ?? 0),
      platformFeeDeducted: Number(d.platformFees ?? d.platformFeeDeducted ?? 0),
      totalNet: Number(d.netEarnings ?? d.totalNet ?? 0),
    };
  },
};
