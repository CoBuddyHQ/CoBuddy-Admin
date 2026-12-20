import axios from '@/lib/api/client';
import { hasPermission } from '@/lib/auth/permissions';
import { StaffRole, type StaffUser } from '@/types/role.types';
import { sosApi } from '@/modules/safety/sos-dashboard/api';
import { ticketsApi } from '@/modules/support/tickets/api';
import { notificationsApi } from '@/modules/marketing/notifications/api';

type Queue = {
  title: string;
  hint: string;
  route: string;
  count: (staff: StaffUser) => Promise<number>;
};

function total(endpoint: string, status: string) {
  return async () => {
    const { data } = await axios.get(endpoint, { params: { status, page: 1, pageSize: 1 } });
    const count = data.meta?.totalItems;
    if (!Number.isSafeInteger(count) || count < 0) throw new Error('Missing queue total');
    return count as number;
  };
}

export function canOpen(staff: StaffUser, route: string) {
  return hasPermission(staff.roles, route.split('/').pop()!);
}

export const queues: Queue[] = [
  {
    title: 'Active SOS alerts',
    hint: 'Check location and coordinate a response',
    route: '/safety/sos-dashboard',
    count: async () => (await sosApi.getAlerts()).length,
  },
  {
    title: 'Identity verification',
    hint: 'Customer and companion KYC awaiting review',
    route: '/verification',
    count: total('/verification/cases', 'PENDING_MANUAL_REVIEW'),
  },
  {
    title: 'Companion applications',
    hint: 'New submissions to assign or review',
    route: '/companion-applications',
    count: total('/companion-applications', 'SUBMITTED'),
  },
  {
    title: 'User reports',
    hint: 'Open reports to investigate',
    route: '/moderation/reports',
    count: total('/moderation/reports', 'OPEN'),
  },
  {
    title: 'Pending reviews',
    hint: 'Approve or remove feedback in Admin',
    route: '/moderation/reviews',
    count: total('/moderation/reviews', 'PENDING'),
  },
  {
    title: 'Open appeals',
    hint: 'Revisit a restriction or decision',
    route: '/moderation/appeals',
    count: total('/moderation/appeals', 'OPEN'),
  },
  {
    title: 'Pending payouts',
    hint: 'Check details before releasing funds',
    route: '/financial/payouts',
    count: total('/financial/payouts', 'PENDING'),
  },
  {
    title: 'Support tickets',
    hint: 'Open, in progress or escalated for your team or assignment',
    route: '/support/tickets',
    count: async (user) => {
      const all = user.roles.some(
        (role) => role === StaffRole.SUPER_ADMIN || role === StaffRole.SUPPORT_LEAD,
      );
      return (await ticketsApi.getTickets()).filter(
        (t) =>
          ['OPEN', 'IN_PROGRESS', 'ESCALATED'].includes(t.status) &&
          (all || !t.assignedToId || t.assignedToId === user.id),
      ).length;
    },
  },
  {
    title: 'Unpublished campaigns',
    hint: 'Unexpired announcements available for review',
    route: '/marketing/notifications',
    count: async () =>
      (await notificationsApi.getNotifications()).filter(
        (n) => n.isPublished === false && (!n.expiresAt || Date.parse(n.expiresAt) > Date.now()),
      ).length,
  },
];
