import type { ComponentType } from 'react';
import {
  ShieldCheck,
  Users,
  Activity,
  MessageSquare,
  AlertTriangle,
  Ban,
  ShieldAlert,
  Star,
  RefreshCcw,
  Siren,
  MapPin,
  AlertCircle,
  UserMinus,
  HeartPulse,
  DollarSign,
  Wallet,
  ArrowRightLeft,
  Undo2,
  Shield,
  FileText,
  TrendingUp,
  RefreshCw,
  Radio,
  Clock,
  LayoutGrid,
  Map,
  Building2,
  TrendingDown,
  Database,
  GraduationCap,
  Megaphone,
  Scale,
  Settings,
  Users2,
  ClipboardList,
  PieChart,
  XCircle,
  Sliders,
  Calendar,
  Home,
  Inbox,
} from 'lucide-react';

export interface AdminMenuItem {
  name: string;
  path: string;
  module: string;
  icon: ComponentType<{ className?: string }>;
  description?: string;
}

export interface AdminMenuGroup {
  title: string;
  items: AdminMenuItem[];
}

export const ADMIN_HOME_ITEM: AdminMenuItem = {
  name: 'Control Center',
  path: '/',
  module: 'home',
  icon: Home,
  description: 'Pending action queue and quick overview of all workflows',
};

export const MENU_GROUPS: AdminMenuGroup[] = [
  {
    title: 'WORKSPACE',
    items: [{ name: 'Request inbox', path: '/inbox', module: 'inbox', icon: Inbox }],
  },
  {
    title: 'VERIFICATION & TRUST',
    items: [
      {
        name: 'Verification Queue',
        path: '/verification',
        module: 'verification',
        icon: ShieldCheck,
        description: 'Approve, reject, or request resubmission for Customer & Companion KYC',
      },
      {
        name: 'Companion Applications',
        path: '/companion-applications',
        module: 'companion-applications',
        icon: Users,
        description: 'Assign, interview, approve, waitlist, or reject new Companions',
      },
      {
        name: 'Trust Score Engine',
        path: '/trust-score',
        module: 'trust-score',
        icon: Activity,
        description: 'Inspect and adjust Companion trust score factors',
      },
    ],
  },
  {
    title: 'MODERATION',
    items: [
      {
        name: 'Reports & Warnings',
        path: '/moderation/reports',
        module: 'reports',
        icon: AlertTriangle,
        description: 'Investigate user reports and issue safety actions',
      },
      {
        name: 'Bans & Suspensions',
        path: '/moderation/bans',
        module: 'bans',
        icon: Ban,
        description: 'Restrict or restore Customer and Companion accounts',
      },
      {
        name: 'Flagged Chat Review',
        path: '/moderation/flagged-chats',
        module: 'flagged-chats',
        icon: MessageSquare,
        description: 'Review conversations flagged by safety checks',
      },
      {
        name: 'Chat Settings',
        path: '/moderation/chat-settings',
        module: 'chat-settings',
        icon: MessageSquare,
      },
      {
        name: 'Risk Scoring',
        path: '/moderation/risk-scoring',
        module: 'risk-scoring',
        icon: ShieldAlert,
      },
      {
        name: 'Reviews Moderation',
        path: '/moderation/reviews',
        module: 'reviews',
        icon: Star,
        description: 'Approve, flag, or remove user reviews',
      },
      {
        name: 'Appeals',
        path: '/moderation/appeals',
        module: 'appeals',
        icon: RefreshCcw,
        description: 'Review and decide ban appeals from users',
      },
    ],
  },
  {
    title: 'SAFETY OPERATIONS',
    items: [
      {
        name: 'Live SOS Dashboard',
        path: '/safety/sos-dashboard',
        module: 'sos-dashboard',
        icon: Siren,
        description: 'Monitor and respond to urgent SOS alerts',
      },
      { name: 'Geofence Alerts', path: '/safety/geofence', module: 'geofence', icon: MapPin },
      {
        name: 'Incident Center',
        path: '/safety/incidents',
        module: 'incidents',
        icon: AlertCircle,
        description: 'Track safety incidents and evidence holds',
      },
      {
        name: 'Age/Minor Escalations',
        path: '/safety/age-escalation',
        module: 'age-escalation',
        icon: UserMinus,
      },
      {
        name: 'Emergency Workflow',
        path: '/safety/emergency-workflow',
        module: 'emergency-workflow',
        icon: HeartPulse,
      },
    ],
  },
  {
    title: 'OPERATIONS & BOOKING',
    items: [
      { name: 'Live Booking Map', path: '/operations/live-map', module: 'live-map', icon: Map },
      {
        name: 'Active Sessions',
        path: '/operations/active-sessions',
        module: 'active-sessions',
        icon: Radio,
        description: 'Track active and ended bookings across cities',
      },
      {
        name: 'Completed Bookings',
        path: '/operations/completed-bookings',
        module: 'completed-bookings',
        icon: Clock,
      },
      {
        name: 'Failed / Cancelled',
        path: '/operations/cancelled-bookings',
        module: 'cancelled-bookings',
        icon: XCircle,
      },
      {
        name: 'Search & Matchmaking',
        path: '/operations/matchmaking',
        module: 'matchmaking',
        icon: Sliders,
      },
    ],
  },
  {
    title: 'FINANCIAL',
    items: [
      {
        name: 'Commission & Pricing',
        path: '/system/config',
        module: 'config',
        icon: DollarSign,
        description: 'Configure platform commission, taxes, and booking rules',
      },
      {
        name: 'Escrow / Wallets',
        path: '/financial/escrow',
        module: 'escrow',
        icon: Wallet,
        description: 'Inspect Admin wallet mirrors and escrow records',
      },
      {
        name: 'Payouts',
        path: '/financial/payouts',
        module: 'payouts',
        icon: ArrowRightLeft,
        description: 'Hold, process, or review Companion payout requests',
      },
      {
        name: 'Refunds & Disputes',
        path: '/financial/refunds',
        module: 'refunds',
        icon: Undo2,
        description: 'Approve or reject refund requests and policies',
      },
      {
        name: 'Booking Disputes',
        path: '/bookings/disputes',
        module: 'booking-disputes',
        icon: Scale,
        description: 'Resolve booking disputes and penalty overrides',
      },
      {
        name: 'Fraud Detection',
        path: '/financial/fraud-detection',
        module: 'fraud-detection',
        icon: Shield,
      },
      {
        name: 'Tax / Invoices',
        path: '/financial/tax-invoices',
        module: 'tax-invoices',
        icon: FileText,
      },
      {
        name: 'Revenue Reports',
        path: '/financial/revenue-reports',
        module: 'revenue-reports',
        icon: TrendingUp,
      },
      {
        name: 'Payment Reconciliation',
        path: '/financial/reconciliation',
        module: 'reconciliation',
        icon: RefreshCw,
      },
    ],
  },
  {
    title: 'BOOKINGS & USERS',
    items: [
      {
        name: 'Live Sessions',
        path: '/safety/live-sessions',
        module: 'live-sessions',
        icon: Radio,
      },
      {
        name: 'Session Audit Logs',
        path: '/operations/session-audit',
        module: 'session-audit',
        icon: ClipboardList,
      },
      {
        name: 'Customer Directory',
        path: '/customers',
        module: 'customers',
        icon: Users,
        description: 'Search, inspect, suspend, or restore Customer accounts',
      },
      {
        name: 'Companion Directory',
        path: '/companions',
        module: 'companions',
        icon: UserMinus,
        description: 'Search, inspect, suspend, or restore Companion accounts',
      },
    ],
  },
  {
    title: 'SUPPORT',
    items: [
      {
        name: 'Tickets',
        path: '/support/tickets',
        module: 'tickets',
        icon: MessageSquare,
        description: 'Reply to Customer and Companion support tickets (live two-way)',
      },
      {
        name: 'SLA Dashboard',
        path: '/support/sla-dashboard',
        module: 'sla-dashboard',
        icon: Activity,
        description: 'Monitor support response SLA breaches',
      },
    ],
  },
  {
    title: 'DISCOVERY & OPS',
    items: [
      {
        name: 'Discovery Config',
        path: '/discovery/ranking-config',
        module: 'ranking-config',
        icon: LayoutGrid,
      },
      {
        name: 'Special Events',
        path: '/discovery/events',
        module: 'events',
        icon: Calendar,
        description: 'Create and manage platform events and banners',
      },
      {
        name: 'City Launch Management',
        path: '/operations/city-launch',
        module: 'city-launch',
        icon: Map,
      },
      {
        name: 'Venue Management',
        path: '/operations/venues',
        module: 'venues',
        icon: Building2,
        description: 'Manage approved safe public booking venues',
      },
      {
        name: 'Growth Abuse Monitoring',
        path: '/operations/growth-abuse',
        module: 'growth-abuse',
        icon: TrendingDown,
      },
    ],
  },
  {
    title: 'PLATFORM CONFIG',
    items: [
      {
        name: 'Master Data Management',
        path: '/system/master-data',
        module: 'master-data',
        icon: Database,
        description: 'Cities, areas, interests, languages, KYC doc types, and reasons',
      },
      {
        name: 'Training & Content',
        path: '/platform-config/training',
        module: 'training',
        icon: GraduationCap,
      },
      {
        name: 'Campaigns & push',
        path: '/marketing/notifications',
        module: 'notifications',
        icon: Megaphone,
        description: 'Publish announcements shown in Customer and Companion apps',
      },
      {
        name: 'Policy & Legal Docs',
        path: '/platform-config/policy-docs',
        module: 'policy-docs',
        icon: Scale,
      },
    ],
  },
  {
    title: 'PRIVACY & COMPLIANCE',
    items: [
      {
        name: 'Data Privacy Requests',
        path: '/legal/data-privacy',
        module: 'data-privacy',
        icon: ShieldCheck,
      },
      {
        name: 'Legal Requests',
        path: '/legal/legal-requests',
        module: 'legal-requests',
        icon: Scale,
      },
    ],
  },
  {
    title: 'ANALYTICS',
    items: [
      {
        name: 'Safety & Trust',
        path: '/analytics/safety',
        module: 'analytics-safety',
        icon: ShieldAlert,
      },
      {
        name: 'Financial',
        path: '/analytics/financial',
        module: 'analytics-financial',
        icon: PieChart,
      },
      {
        name: 'Operational',
        path: '/analytics/operational',
        module: 'analytics-operational',
        icon: Activity,
      },
      { name: 'Growth', path: '/analytics/growth', module: 'analytics-growth', icon: TrendingUp },
    ],
  },
  {
    title: 'SYSTEM & CONFIG',
    items: [
      { name: 'Audit Logs', path: '/system/audit-logs', module: 'audit-logs', icon: ClipboardList },
      {
        name: 'Dynamic App Configs',
        path: '/system/app-configs',
        module: 'app-configs',
        icon: Settings,
      },
      { name: 'Employee Mgmt', path: '/system/employees', module: 'employees', icon: Users2 },
    ],
  },
];
