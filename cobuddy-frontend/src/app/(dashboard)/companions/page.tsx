'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/PageHeader';
import { useCompanions } from '@/modules/companions/hooks/useCompanions';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { PaginationControls } from '@/components/ui/pagination-controls';
import { useAuthStore } from '@/store/authStore';
import type { CompanionRecord, EffectivePresence } from '@/modules/companions/types';
import {
  AlertTriangle,
  Ban,
  CheckCircle,
  Clock,
  Loader2,
  RefreshCw,
  Search,
  Wifi,
  WifiOff,
} from 'lucide-react';

type PresenceFilter = 'ALL' | 'AVAILABLE' | 'ONLINE_UNAVAILABLE' | 'STALE' | 'OFFLINE' | 'UNKNOWN';
type StatusFilter = 'ALL' | 'ACTIVE' | 'SUSPENDED' | 'BANNED';
type VerificationFilter = 'ALL' | 'VERIFIED' | 'PENDING' | 'REJECTED';

function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Never recorded';
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return 'Unknown';
  const diffMin = Math.floor((Date.now() - ms) / 60_000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ms).toLocaleDateString('en-IN');
}

function PresenceBadge({
  presence,
  lastSeenAt,
}: {
  presence: EffectivePresence;
  lastSeenAt: string | null;
}) {
  const config: Record<EffectivePresence, { label: string; className: string; icon: typeof Wifi }> =
    {
      AVAILABLE: {
        label: 'Online · Book Now + Scheduled',
        className: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
        icon: Wifi,
      },
      ONLINE_UNAVAILABLE: {
        label: 'Online · Scheduled Only',
        className: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
        icon: Clock,
      },
      STALE: {
        label: 'Stale (>30m)',
        className: 'border-orange-500/40 bg-orange-500/10 text-orange-700 dark:text-orange-300',
        icon: AlertTriangle,
      },
      OFFLINE: {
        label: 'Offline · Scheduled Only',
        className: 'border-border bg-muted text-muted-foreground',
        icon: WifiOff,
      },
      UNKNOWN: {
        label: 'Unknown',
        className: 'border-dashed border-border bg-transparent text-muted-foreground',
        icon: WifiOff,
      },
    };
  const cfg = config[presence] ?? config.UNKNOWN;
  const Icon = cfg.icon;
  return (
    <div className="flex flex-col gap-0.5 items-start">
      <Badge variant="outline" className={`gap-1 ${cfg.className}`}>
        <Icon className="h-3 w-3" />
        {cfg.label}
      </Badge>
      <span className="text-[11px] text-muted-foreground">{formatRelativeTime(lastSeenAt)}</span>
    </div>
  );
}

export default function CompanionsPage() {
  const canManage = useAuthStore((state) =>
    state.user?.roles.some((role) => ['SUPER_ADMIN', 'MODERATOR', 'SUPPORT_LEAD'].includes(role)),
  );
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [verificationFilter, setVerificationFilter] = useState<VerificationFilter>('ALL');
  const [presenceFilter, setPresenceFilter] = useState<PresenceFilter>('ALL');
  const [pendingAction, setPendingAction] = useState<{
    companion: CompanionRecord;
    nextStatus: 'ACTIVE' | 'SUSPENDED';
  } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { companions, meta, isLoading, isFetching, isError, refetch, updateStatus, isUpdating } =
    useCompanions({
      page,
      pageSize: 20,
      search: debouncedSearch || undefined,
      status: statusFilter === 'ALL' ? undefined : statusFilter,
      verificationStatus: verificationFilter === 'ALL' ? undefined : verificationFilter,
      presence: presenceFilter === 'ALL' ? undefined : presenceFilter,
    });

  const summary = {
    total: meta?.totalItems ?? companions.length,
    availableOnPage: companions.filter((c) => c.effectivePresence === 'AVAILABLE').length,
    verifiedOnPage: companions.filter((c) => c.verificationStatus === 'VERIFIED').length,
    staleOnPage: companions.filter((c) => c.effectivePresence === 'STALE').length,
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Companion Directory"
        description="Server-filtered directory separating Account Status, KYC Verification, and 30-minute Live Presence."
        action={
          <div className="flex items-center gap-2">
            <Link href="/operations/live-map">
              <Button variant="outline" size="sm">
                Live Map
              </Button>
            </Link>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
          </div>
        }
      />

      {!isError && (
        <section className="grid gap-3 grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-4">
              <div className="text-xs font-medium text-muted-foreground">Matching Companions</div>
              <div className="text-2xl font-bold mt-1">{isLoading ? '—' : summary.total}</div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs font-medium text-muted-foreground">Available (This Page)</div>
              <div className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
                {isLoading ? '—' : summary.availableOnPage}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs font-medium text-muted-foreground">Verified (This Page)</div>
              <div className="text-2xl font-bold mt-1 text-primary">
                {isLoading ? '—' : summary.verifiedOnPage}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs font-medium text-muted-foreground">
                Stale &gt;30m (This Page)
              </div>
              <div className="text-2xl font-bold mt-1 text-amber-600 dark:text-amber-400">
                {isLoading ? '—' : summary.staleOnPage}
              </div>
            </CardContent>
          </Card>
        </section>
      )}

      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <CardTitle>All Companions</CardTitle>
              <CardDescription>
                {isError
                  ? 'Directory failed to load from the server.'
                  : `Showing ${companions.length} companion(s)${meta ? ` · Total ${meta.totalItems} matching` : ''}.`}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search name, phone, email, ID..."
                  className="pl-9"
                  aria-label="Search companions"
                />
              </div>
              <select
                aria-label="Account status filter"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as StatusFilter);
                  setPage(1);
                }}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="ALL">All accounts</option>
                <option value="ACTIVE">Active</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="BANNED">Banned</option>
              </select>
              <select
                aria-label="Verification status filter"
                value={verificationFilter}
                onChange={(e) => {
                  setVerificationFilter(e.target.value as VerificationFilter);
                  setPage(1);
                }}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="ALL">All KYC</option>
                <option value="VERIFIED">Verified</option>
                <option value="PENDING">Pending</option>
                <option value="REJECTED">Rejected</option>
              </select>
              <select
                aria-label="Live presence filter"
                value={presenceFilter}
                onChange={(e) => {
                  setPresenceFilter(e.target.value as PresenceFilter);
                  setPage(1);
                }}
                className="h-9 rounded-md border border-input bg-background px-2.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="ALL">All presence</option>
                <option value="AVAILABLE">Online · Available</option>
                <option value="ONLINE_UNAVAILABLE">Online · Busy</option>
                <option value="STALE">Stale (&gt;30m)</option>
                <option value="OFFLINE">Offline</option>
                <option value="UNKNOWN">Unknown</option>
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div className="flex min-h-48 items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Loading companions...</span>
            </div>
          ) : isError ? (
            <div
              role="alert"
              className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center"
            >
              <AlertTriangle className="h-6 w-6 text-destructive" />
              <div className="space-y-1">
                <p className="font-medium text-sm">Unable to load companions</p>
                <p className="text-xs text-muted-foreground">
                  The Admin API did not respond successfully. No empty list is assumed.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>
                Retry
              </Button>
            </div>
          ) : (
            <>
              <Table className="w-full min-w-[1060px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[170px]">Companion</TableHead>
                    <TableHead className="min-w-[150px]">Contact / City</TableHead>
                    <TableHead className="min-w-[190px]">Presence & Booking Area</TableHead>
                    <TableHead className="min-w-[100px]">Account</TableHead>
                    <TableHead className="min-w-[100px]">KYC</TableHead>
                    <TableHead className="min-w-[120px]">Trust Score</TableHead>
                    <TableHead className="min-w-[80px]">Sessions</TableHead>
                    <TableHead className="min-w-[90px]">Earnings</TableHead>
                    <TableHead className="min-w-[120px] text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {companions.map((companion) => (
                    <TableRow key={companion.id}>
                      <TableCell className="font-medium">
                        <Link
                          href={`/companions/${companion.id}`}
                          className="font-medium hover:underline text-primary block"
                        >
                          {companion.name && companion.name !== 'Companion'
                            ? companion.name
                            : companion.phone || 'Companion'}
                        </Link>
                        <div
                          className="text-xs text-muted-foreground truncate max-w-[170px] font-mono"
                          title={companion.id}
                        >
                          {companion.id}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">{companion.email || '—'}</div>
                        <div className="text-xs text-muted-foreground">
                          {companion.phone}
                          {companion.cityName ? ` · ${companion.cityName}` : ''}
                        </div>
                      </TableCell>
                      <TableCell>
                        <PresenceBadge
                          presence={companion.effectivePresence}
                          lastSeenAt={companion.lastSeenAt}
                        />
                        {companion.cityName ? (
                          <div className="text-[11px] text-muted-foreground mt-1">
                            Taking bookings in:{' '}
                            <span className="font-medium text-foreground">
                              {companion.cityName}
                            </span>
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            companion.status === 'ACTIVE'
                              ? 'outline'
                              : companion.status === 'BANNED'
                                ? 'destructive'
                                : 'secondary'
                          }
                        >
                          {companion.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            companion.verificationStatus === 'VERIFIED'
                              ? 'default'
                              : companion.verificationStatus === 'REJECTED'
                                ? 'destructive'
                                : 'secondary'
                          }
                        >
                          {companion.verificationStatus}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="text-sm font-medium">{companion.trustScore}/100</div>
                          <div className="w-16 h-2 bg-secondary rounded-full overflow-hidden">
                            <div
                              className={`h-full ${
                                companion.trustScore >= 80
                                  ? 'bg-emerald-500'
                                  : companion.trustScore >= 50
                                    ? 'bg-amber-500'
                                    : 'bg-destructive'
                              }`}
                              style={{
                                width: `${Math.max(0, Math.min(100, companion.trustScore))}%`,
                              }}
                            />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>{companion.totalSessions}</TableCell>
                      <TableCell>₹{companion.totalEarnings.toLocaleString('en-IN')}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          {canManage ? (
                            companion.status === 'ACTIVE' ? (
                              <Button
                                variant="destructive"
                                size="sm"
                                disabled={isUpdating}
                                onClick={() =>
                                  setPendingAction({ companion, nextStatus: 'SUSPENDED' })
                                }
                                title="Suspend Companion"
                              >
                                <Ban className="h-4 w-4 mr-1" /> Suspend
                              </Button>
                            ) : (
                              <Button
                                variant="default"
                                size="sm"
                                disabled={isUpdating}
                                onClick={() =>
                                  setPendingAction({ companion, nextStatus: 'ACTIVE' })
                                }
                                title="Restore Companion"
                              >
                                <CheckCircle className="h-4 w-4 mr-1" /> Restore
                              </Button>
                            )
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {companions.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No companions match your current filters.
                </p>
              )}
              <PaginationControls meta={meta} page={page} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(pendingAction)}
        onOpenChange={(open) => !open && setPendingAction(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {pendingAction?.nextStatus === 'SUSPENDED'
                ? 'Suspend Companion Account?'
                : 'Restore Companion Account?'}
            </DialogTitle>
            <DialogDescription>
              {pendingAction?.nextStatus === 'SUSPENDED'
                ? `${pendingAction?.companion.name || 'This companion'} will be suspended locally and queued via the durable outbox to sign out the Companion app.`
                : `${pendingAction?.companion.name || 'This companion'} will be restored locally and synced via the durable outbox to the Companion app.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingAction(null)}>
              Cancel
            </Button>
            <Button
              variant={pendingAction?.nextStatus === 'SUSPENDED' ? 'destructive' : 'default'}
              onClick={() => {
                if (pendingAction) {
                  updateStatus({
                    id: pendingAction.companion.id,
                    status: pendingAction.nextStatus,
                  });
                }
                setPendingAction(null);
              }}
            >
              {pendingAction?.nextStatus === 'SUSPENDED' ? 'Confirm Suspend' : 'Confirm Restore'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
