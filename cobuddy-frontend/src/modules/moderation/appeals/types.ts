export type AppealStatus = 'OPEN' | 'REVIEWING' | 'APPROVED' | 'REJECTED' | 'CLOSED';
export type Decision = { id: string; status: 'APPROVED' | 'REJECTED'; reviewNote: string };
export interface AppealItem {
  id: string;
  banId: string;
  ban?: { userId: string; userType: string; reason: string; liftedAt: string | null } | null;
  appealReason: string;
  status: AppealStatus;
  createdAt: string;
  reviewNote?: string;
}
