'use client';

import Link from 'next/link';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/authStore';
import { hasPermission } from '@/lib/auth/permissions';
import { isRouteReleased } from '@/lib/release';
import { useStaffNotifications } from '@/modules/system/staff-notifications/hooks/useStaffNotifications';
import {
  ShieldCheck,
  Users,
  Siren,
  MessageSquare,
  Activity,
  ArrowRight,
  AlertTriangle,
  Wallet,
  Radio,
  Star,
  Database,
  CheckCircle2,
  Clock,
} from 'lucide-react';

interface SyncRow {
  area: string;
  adminControls: string;
  status: 'LIVE' | 'PARTIAL' | 'PENDING_BACKEND';
  note: string;
}

const SYNC_STATUS_ROWS: SyncRow[] = [
  {
    area: 'KYC & Companion Approval',
    adminControls: 'Approve / Reject / Request Resubmission',
    status: 'LIVE',
    note: 'Syncs back to Customer & Companion apps (DigiLocker idDocumentUrl now optional).',
  },
  {
    area: 'Support Tickets & Replies',
    adminControls: 'Assign / Reply / Update Status',
    status: 'LIVE',
    note: 'Two-way sync to Customer & Companion apps with live notifications.',
  },
  {
    area: 'Bans, Suspensions & Appeals',
    adminControls: 'Suspend / Restore / Approve Appeal',
    status: 'LIVE',
    note: 'Updates account status and revokes active tokens on mobile apps.',
  },
  {
    area: 'Master Data & Config',
    adminControls: 'Cities, Venues, Fees, Events, Policies',
    status: 'LIVE',
    note: 'Mobile apps pull latest bundle (Customer 5s cache, Companion 5m cache).',
  },
  {
    area: 'Bookings, Sessions & Reviews',
    adminControls: 'Monitor / Flag / End / Remove Review',
    status: 'PARTIAL',
    note: 'Mobile syncs into Admin; Admin end-session & review-remove callbacks pending.',
  },
  {
    area: 'SOS & Safety Incidents',
    adminControls: 'Track / Acknowledge / Evidence Hold',
    status: 'PARTIAL',
    note: 'Alerts arrive in Admin; resolve status callback to mobile pending.',
  },
  {
    area: 'Bank, Wallet, Refunds & Payouts',
    adminControls: 'Local queue only (markPaid / process = 503)',
    status: 'PENDING_BACKEND',
    note: 'Awaiting live RazorpayX fund-account sync, Cashfree live keys & S2S ledger sync.',
  },
  {
    area: 'Profile & Gallery Photo Moderation',
    adminControls: 'No dedicated moderation queue yet',
    status: 'PENDING_BACKEND',
    note: 'Photo-match results stay in Companion DB; Admin sync & callback pending.',
  },
];

export default function AdminControlCenterPage() {
  const user = useAuthStore((state) => state.user);
  const roles = user?.roles || [];
  const { counts } = useStaffNotifications();

  const canSee = (moduleKey: string, path: string) =>
    isRouteReleased(path) && hasPermission(roles, moduleKey);

  const actionCards = [
    {
      title: 'Verification Queue',
      description: 'KYC documents & selfies waiting review',
      href: '/verification',
      count: counts.verification,
      icon: ShieldCheck,
      urgent: false,
      visible: canSee('verification', '/verification'),
    },
    {
      title: 'Live SOS Alerts',
      description: 'Active emergency alerts needing action',
      href: '/safety/sos-dashboard',
      count: counts.sos,
      icon: Siren,
      urgent: counts.sos > 0,
      visible: canSee('sos-dashboard', '/safety/sos-dashboard'),
    },
    {
      title: 'Open Support Tickets',
      description: 'Customer & Companion requests awaiting reply',
      href: '/support/tickets',
      count: counts.tickets,
      icon: MessageSquare,
      urgent: false,
      visible: canSee('tickets', '/support/tickets'),
    },
    {
      title: 'SLA Breaches',
      description: 'Overdue tickets past response SLA',
      href: '/support/sla-dashboard',
      count: counts.sla,
      icon: Activity,
      urgent: counts.sla > 0,
      visible: canSee('sla-dashboard', '/support/sla-dashboard'),
    },
  ].filter((c) => c.visible);

  const quickSections = [
    {
      title: 'Review & Approvals',
      subtitle: 'Handle pending onboarding, KYC, and safety reviews',
      links: [
        {
          label: 'Companion Applications',
          href: '/companion-applications',
          icon: Users,
          visible: canSee('companion-applications', '/companion-applications'),
        },
        {
          label: 'Verification Queue',
          href: '/verification',
          icon: ShieldCheck,
          visible: canSee('verification', '/verification'),
        },
        {
          label: 'Reviews Moderation',
          href: '/moderation/reviews',
          icon: Star,
          visible: canSee('reviews', '/moderation/reviews'),
        },
        {
          label: 'Reports & Warnings',
          href: '/moderation/reports',
          icon: AlertTriangle,
          visible: canSee('reports', '/moderation/reports'),
        },
      ].filter((l) => l.visible),
    },
    {
      title: 'Users & Live Operations',
      subtitle: 'Manage accounts, bookings, and active sessions',
      links: [
        {
          label: 'Customer Directory',
          href: '/customers',
          icon: Users,
          visible: canSee('customers', '/customers'),
        },
        {
          label: 'Companion Directory',
          href: '/companions',
          icon: Users,
          visible: canSee('companions', '/companions'),
        },
        {
          label: 'Active Sessions',
          href: '/operations/active-sessions',
          icon: Radio,
          visible: canSee('active-sessions', '/operations/active-sessions'),
        },
        {
          label: 'Live SOS Dashboard',
          href: '/safety/sos-dashboard',
          icon: Siren,
          visible: canSee('sos-dashboard', '/safety/sos-dashboard'),
        },
      ].filter((l) => l.visible),
    },
    {
      title: 'Finance & Configuration',
      subtitle: 'Check payouts, refunds, master data, and pricing rules',
      links: [
        {
          label: 'Payouts',
          href: '/financial/payouts',
          icon: Wallet,
          visible: canSee('payouts', '/financial/payouts'),
        },
        {
          label: 'Refunds & Disputes',
          href: '/financial/refunds',
          icon: Wallet,
          visible: canSee('refunds', '/financial/refunds'),
        },
        {
          label: 'Master Data',
          href: '/system/master-data',
          icon: Database,
          visible: canSee('master-data', '/system/master-data'),
        },
        {
          label: 'Commission & Pricing',
          href: '/system/config',
          icon: Database,
          visible: canSee('config', '/system/config'),
        },
      ].filter((l) => l.visible),
    },
  ].filter((section) => section.links.length > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back${user?.name ? `, ${user.name.split(' ')[0]}` : ''}`}
        description="KoBuddy Admin Control Center — monitor live queues, review requests, and jump to any screen with Ctrl+K."
      />

      {actionCards.length > 0 && (
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {actionCards.map((card) => (
            <Link key={card.href} href={card.href} className="group block">
              <Card
                className={
                  card.urgent
                    ? 'h-full border-destructive/50 bg-destructive/5 transition-colors group-hover:border-destructive'
                    : 'h-full transition-colors group-hover:border-amber-500/50'
                }
              >
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{card.title}</CardTitle>
                  <card.icon
                    className={
                      card.urgent
                        ? 'h-5 w-5 text-destructive'
                        : 'h-5 w-5 text-amber-600 dark:text-amber-400'
                    }
                  />
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold tracking-tight">{card.count}</div>
                  <p className="text-xs text-muted-foreground mt-1">{card.description}</p>
                  <div className="mt-3 flex items-center text-xs font-medium text-primary group-hover:underline">
                    Open queue <ArrowRight className="ml-1 h-3.5 w-3.5" />
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </section>
      )}

      {quickSections.length > 0 && (
        <section className="grid gap-4 lg:grid-cols-3">
          {quickSections.map((section) => (
            <Card key={section.title} className="flex flex-col">
              <CardHeader>
                <CardTitle className="text-base">{section.title}</CardTitle>
                <CardDescription>{section.subtitle}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-2 mt-auto">
                {section.links.map((link) => (
                  <Button
                    key={link.href}
                    variant="outline"
                    className="justify-between h-10"
                    render={<Link href={link.href} />}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <link.icon className="h-4 w-4 text-muted-foreground shrink-0" />
                      <span className="truncate">{link.label}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </Button>
                ))}
              </CardContent>
            </Card>
          ))}
        </section>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Mobile-to-Admin Sync Status</CardTitle>
          <CardDescription>
            Transparent status of which Admin actions currently sync live back to Customer &amp;
            Companion apps versus pending backend integrations.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          {SYNC_STATUS_ROWS.map((row) => (
            <div
              key={row.area}
              className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 justify-between"
            >
              <div className="min-w-0">
                <div className="font-medium text-sm">{row.area}</div>
                <div className="text-xs text-muted-foreground">
                  {row.adminControls} — {row.note}
                </div>
              </div>
              <Badge
                variant={
                  row.status === 'LIVE'
                    ? 'default'
                    : row.status === 'PARTIAL'
                      ? 'secondary'
                      : 'outline'
                }
                className="shrink-0 w-fit gap-1"
              >
                {row.status === 'LIVE' ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <Clock className="h-3 w-3" />
                )}
                {row.status === 'LIVE'
                  ? 'Live Two-Way'
                  : row.status === 'PARTIAL'
                    ? 'Partial Sync'
                    : 'Pending Setup'}
              </Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
