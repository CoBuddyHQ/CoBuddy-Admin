export type EffectivePresence =
  'AVAILABLE' | 'ONLINE_UNAVAILABLE' | 'STALE' | 'OFFLINE' | 'UNKNOWN';

export type SyncStatus = 'SYNCED' | 'PENDING' | 'FAILED' | 'BLOCKED';

export interface CompanionRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  cityName?: string | null;
  joinDate: string;
  verificationStatus: 'VERIFIED' | 'PENDING' | 'REJECTED';
  trustScore: number;
  totalEarnings: number;
  totalSessions: number;
  status: 'ACTIVE' | 'SUSPENDED' | 'BANNED';
  isOnline: boolean;
  isAvailable: boolean;
  presenceReason: string | null;
  presenceUpdatedAt: string | null;
  lastActiveAt: string | null;
  lastSeenAt: string | null;
  effectivePresence: EffectivePresence;
  isPresenceStale: boolean;
}

export interface CompanionListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: 'ACTIVE' | 'SUSPENDED' | 'BANNED';
  verificationStatus?: 'VERIFIED' | 'PENDING' | 'REJECTED';
  presence?: 'AVAILABLE' | 'ONLINE_UNAVAILABLE' | 'ONLINE' | 'STALE' | 'OFFLINE' | 'UNKNOWN';
}

export interface StatusUpdateResult {
  syncStatus?: SyncStatus;
  syncError?: string | null;
  outboxId?: string | null;
  message?: string;
}

export interface TrustScoreHistoryEntry {
  id: string;
  date: string;
  oldScore: number;
  newScore: number;
  reason: string;
}

export interface SessionHistoryEntry {
  id: string;
  date: string;
  customerName: string;
  activity: string;
  durationMins: number;
  earnings: number;
}

export interface EarningsBreakdown {
  baseEarnings: number;
  bonusEarnings: number;
  platformFeeDeducted: number;
  totalNet: number;
}
