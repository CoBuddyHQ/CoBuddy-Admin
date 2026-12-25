'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/authStore';
import { hasPermission } from '@/lib/auth/permissions';
import { isRouteReleased } from '@/lib/release';
import axios from '@/lib/api/client';
import { useStaffNotifications } from '@/modules/system/staff-notifications/hooks/useStaffNotifications';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Database,
  MessageSquare,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Star,
  UserCog,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';

type SyncAreaStatus = 'LIVE' | 'DEGRADED' | 'PARTIAL' | 'BLOCKED';

interface ServiceProbe {
  configured: boolean;
  reachable: boolean;
  httpStatus: number | null;
  latencyMs: number | null;
  error: string | null;
}

interface SyncStatusResponse {
  checkedAt: string;
  internalSecretConfigured: boolean;
  services: {
    customerBackend: ServiceProbe;
    companionBackend: ServiceProbe;
  };
  outbox: {
    pending: number;
    failed: number;
    blocked: number;
    synced: number;
  };
  queues: {
    pendingKycCases: number;
    pendingProfileChanges: number;
  };
  areas: Array<{
    area: string;
    adminControls: string;
    status: SyncAreaStatus;
    note: string;
    latencyMs: number | null;
  }>;
}

function StatusPill({ status }: { status: SyncAreaStatus }) {
  if (status === 'LIVE') {
    return (
      <Badge
        variant="outline"
        className="shrink-0 w-fit gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
      >
        <CheckCircle2 className="h-3 w-3" />
        Live Verified
      </Badge>
    );
  }
  if (status === 'DEGRADED') {
    return (
      <Badge
        variant="outline"
        className="shrink-0 w-fit gap-1 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
      >
        <AlertTriangle className="h-3 w-3" />
        Degraded
      </Badge>
    );
  }
  if (status === 'PARTIAL') {
    return (
      <Badge variant="secondary" className="shrink-0 w-fit gap-1">
        <Clock className="h-3 w-3" />
        Partial Sync
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="shrink-0 w-fit gap-1 border-destructive/40 bg-destructive/10 text-destructive"
    >
      <XCircle className="h-3 w-3" />
      Blocked / Guarded
    </Badge>
  );
}

function ServiceHealthChip({ label, probe }: { label: string; probe?: ServiceProbe }) {
  if (!probe) return null;
  const ok = probe.reachable;
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2 text-xs">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={`h-2 w-2 rounded-full shrink-0 ${ok ? 'bg-emerald-500' : 'bg-destructive'}`}
        />
        <span className="font-medium truncate">{label}</span>
      </div>
      <span className="text-muted-foreground whitespace-nowrap">
        {ok
          ? `HTTP ${probe.httpStatus ?? 200} · ${probe.latencyMs ?? '?'}ms`
          : probe.error || 'Unavailable'}
      </span>
    </div>
  );
}

export default function AdminControlCenterPage() {
  const user = useAuthStore((state) => state.user);
  const roles = user?.roles || [];
  const { counts } = useStaffNotifications();

  const syncQuery = useQuery({
    queryKey: ['system', 'sync-status'],
    queryFn: async (): Promise<SyncStatusResponse> => {
      const res = await axios.get('/system/sync-status');
      return res.data.data;
    },
    refetchInterval: 60_000,
    retry: 1,
  });

  const sync = syncQuery.data;
  const canSee = (moduleKey: string, path: string) =>
    isRouteReleased(path) && hasPermission(roles, moduleKey);

  const actionCards = [
    {
      title: 'Verification Queue',
      description: 'KYC cases awaiting manual review',
      href: '/verification',
      count: sync?.queues.pendingKycCases ?? counts.verification,
      icon: ShieldCheck,
      urgent: false,
      visible: canSee('verification', '/verification'),
    },
    {
      title: 'Profile Changes',
      description: 'Locked identity & staged photo requests',
      href: '/verification',
      count: sync?.queues.pendingProfileChanges ?? 0,
      icon: UserCog,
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
    {
      title: 'Outbox Failures',
      description: 'Failed or blocked mobile sync events',
      href: '/system/audit-logs',
      count: (sync?.outbox.failed ?? 0) + (sync?.outbox.blocked ?? 0),
      icon: ShieldAlert,
      urgent: (sync?.outbox.failed ?? 0) + (sync?.outbox.blocked ?? 0) > 0,
      visible: canSee('audit-logs', '/system/audit-logs'),
    },
  ].filter((c) => c.visible);

  const quickSections = [
    {
      title: 'Review & Approvals',
      subtitle: 'Handle onboarding, KYC, identity corrections, and moderation',
      links: [
        {
          label: 'Companion Applications',
          href: '/companion-applications',
          icon: Users,
          visible: canSee('companion-applications', '/companion-applications'),
        },
        {
          label: 'Verification & Profile Changes',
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
      subtitle: 'Manage accounts, live presence, bookings, and safety',
      links: [
        {
          label: 'Customer Directory',
          href: '/customers',
          icon: Users,
          visible: canSee('customers', '/customers'),
        },
        {
          label: 'Companion Directory (Presence)',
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
      subtitle: 'Review payouts, refunds, master data, and pricing rules',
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
        description="KoBuddy Admin Control Center — measured live health, actionable review queues, and quick Ctrl+K navigation."
        action={
          <div className="flex items-center gap-3">
            {sync?.checkedAt && (
              <span className="text-xs text-muted-foreground hidden sm:inline">
                Last checked {new Date(sync.checkedAt).toLocaleTimeString('en-IN')}
              </span>
            )}
            <Button
              variant="outline"
              size="sm"
              disabled={syncQuery.isFetching}
              onClick={() => void syncQuery.refetch()}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${syncQuery.isFetching ? 'animate-spin' : ''}`} />
              Refresh Status
            </Button>
          </div>
        }
      />

      {actionCards.length > 0 && (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {actionCards.map((card) => (
            <Link key={card.title} href={card.href} className="group block">
              <Card
                className={
                  card.urgent
                    ? 'h-full border-destructive/50 bg-destructive/5 transition-all group-hover:border-destructive'
                    : 'h-full transition-all group-hover:border-primary/50 group-hover:shadow-sm'
                }
              >
                <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">{card.title}</CardTitle>
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                      card.urgent
                        ? 'bg-destructive/15 text-destructive'
                        : 'bg-primary/10 text-primary'
                    }`}
                  >
                    <card.icon className="h-4 w-4" />
                  </span>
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
                      <link.icon className="h-4 w-4 text-primary shrink-0" />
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
        <CardHeader className="gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <CardTitle className="text-base">Measured Mobile-to-Admin Sync Health</CardTitle>
              <CardDescription>
                Live health probes, durable outbox counts, and safeguarded provider gates — no
                static &ldquo;Live Two-Way&rdquo; claims.
              </CardDescription>
            </div>
            {sync && (
              <Badge variant={sync.internalSecretConfigured ? 'outline' : 'destructive'}>
                S2S Auth: {sync.internalSecretConfigured ? 'Configured' : 'Missing'}
              </Badge>
            )}
          </div>
          {sync && (
            <div className="grid gap-2 sm:grid-cols-2">
              <ServiceHealthChip label="Customer Backend" probe={sync.services.customerBackend} />
              <ServiceHealthChip label="Companion Backend" probe={sync.services.companionBackend} />
            </div>
          )}
        </CardHeader>
        <CardContent>
          {syncQuery.isError ? (
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="text-sm text-destructive">
                Unable to measure live backend sync health. Check connectivity and retry.
              </div>
              <Button variant="outline" size="sm" onClick={() => void syncQuery.refetch()}>
                Retry
              </Button>
            </div>
          ) : syncQuery.isLoading ? (
            <div className="py-6 text-sm text-muted-foreground">Measuring service health...</div>
          ) : (
            <div className="divide-y">
              {(sync?.areas ?? []).map((row) => (
                <div
                  key={row.area}
                  className="py-3 flex flex-col sm:flex-row sm:items-center gap-2 justify-between"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-sm flex items-center gap-2">
                      <span>{row.area}</span>
                      {typeof row.latencyMs === 'number' && (
                        <span className="text-[11px] font-normal text-muted-foreground">
                          {row.latencyMs}ms
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {row.adminControls} — {row.note}
                    </div>
                  </div>
                  <StatusPill status={row.status} />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
