'use client';

import { useEffect, useState } from 'react';
import { ListDetailTemplate } from '@/components/templates/ListDetailTemplate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { hasPermission } from '@/lib/auth/permissions';
import { useAuthStore } from '@/store/authStore';
import {
  SessionDetailsPanel,
  formatTimestamp,
} from '@/modules/operations/active-sessions/components/SessionDetailsPanel';
import { useActiveSessions } from '@/modules/operations/active-sessions/hooks/useActiveSessions';
import {
  STATUS_DISPLAY_LABELS,
  formatSessionStatus,
} from '@/modules/operations/active-sessions/session-realtime';
import type { SessionViewTab } from '@/modules/operations/active-sessions/types';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';

const STATUS_FILTERS_BY_VIEW: Record<SessionViewTab, string[]> = {
  active: ['ALL', 'IN_PROGRESS', 'EXTENDED'],
  ended: [
    'ALL',
    'COMPLETED',
    'CUSTOMER_CANCELLED',
    'COMPANION_CANCELLED',
    'COMPANION_EARLY_END',
    'ADMIN_CANCELLED',
    'NO_SHOW_CUSTOMER',
    'NO_SHOW_COMPANION',
  ],
  all: [
    'ALL',
    'IN_PROGRESS',
    'EXTENDED',
    'COMPLETED',
    'CUSTOMER_CANCELLED',
    'COMPANION_CANCELLED',
    'COMPANION_EARLY_END',
    'ADMIN_CANCELLED',
    'NO_SHOW_CUSTOMER',
    'NO_SHOW_COMPANION',
  ],
};

function getRowStatusBadgeClass(status: string, viewGroup: string): string {
  if (status === 'IN_PROGRESS') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  if (status === 'EXTENDED') return 'border-amber-200 bg-amber-50 text-amber-700';
  if (status === 'COMPLETED') return 'border-slate-200 bg-slate-100 text-slate-700';
  if (viewGroup === 'ENDED') return 'border-rose-200 bg-rose-50 text-rose-700';
  return 'border-slate-200 bg-slate-100 text-slate-700';
}

export default function ActiveSessionsPage() {
  const user = useAuthStore((state) => state.user);
  const canViewSessions = user ? hasPermission(user.roles, 'ops.activeSessions') : true;
  const canEndSessions = user ? hasPermission(user.roles, 'ops.activeSessions') : false;

  const [view, setView] = useState<SessionViewTab>('active');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const initialSession = params.get('sessionId');
    const initialView = params.get('view');
    if (initialView === 'active' || initialView === 'ended' || initialView === 'all') {
      setView(initialView);
    }
    if (initialSession?.trim()) {
      setSelectedSessionId(initialSession.trim());
    }
  }, []);

  const {
    sessions,
    counts,
    isLoading,
    isFetching,
    isError,
    error,
    selectedSession,
    isDetailLoading,
    isDetailError,
    detailError,
    connectionState,
    lastUpdatedAt,
    staleWarning,
    refreshNow,
    endSession,
    isEndingSession,
  } = useActiveSessions(
    {
      view,
      status: statusFilter,
      q: searchQuery,
    },
    selectedSessionId,
    { enabled: canViewSessions },
  );

  if (user && !canViewSessions) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
        Access Restricted: Your Admin role does not include Operations Sessions permissions.
      </div>
    );
  }

  const handleViewChange = (nextView: SessionViewTab) => {
    setView(nextView);
    setStatusFilter('ALL');
  };

  const handleSelectSession = (id: string) => {
    setSelectedSessionId(id);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('sessionId', id);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const handleCloseDetail = () => {
    setSelectedSessionId(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('sessionId');
      window.history.replaceState({}, '', url.toString());
    }
  };

  const statusOptions = STATUS_FILTERS_BY_VIEW[view];

  const headerAction = (
    <div className="flex flex-wrap items-center gap-2">
      <div
        data-testid="realtime-status-badge"
        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
          connectionState === 'live'
            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
            : connectionState === 'error'
              ? 'border-rose-200 bg-rose-50 text-rose-700'
              : 'border-amber-200 bg-amber-50 text-amber-800'
        }`}
      >
        {connectionState === 'live' ? (
          <>
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            Live
          </>
        ) : connectionState === 'error' ? (
          <>
            <WifiOff className="h-3.5 w-3.5" />
            Offline
          </>
        ) : (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Reconnecting
          </>
        )}
      </div>
      <span className="text-xs text-slate-500" data-testid="last-updated-label">
        Last updated {lastUpdatedAt ? formatTimestamp(lastUpdatedAt) : 'Not loaded'}
      </span>
      <Button
        variant="outline"
        size="sm"
        onClick={() => void refreshNow()}
        disabled={isFetching}
        aria-label="Refresh sessions"
      >
        <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
        Refresh
      </Button>
    </div>
  );

  const listControls = (
    <div className="flex w-full flex-col gap-3">
      {/* KPI summary cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="border-slate-200 p-3.5 shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active Sessions</span>
            <Activity className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900" data-testid="count-active">
            {counts.active}
          </div>
        </Card>
        <Card className="border-slate-200 p-3.5 shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Ended Sessions</span>
            <CheckCircle2 className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900" data-testid="count-ended">
            {counts.ended}
          </div>
        </Card>
        <Card className="border-slate-200 p-3.5 shadow-none">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Active SOS</span>
            <ShieldAlert className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-700" data-testid="count-sos">
            {counts.sos}
          </div>
        </Card>
      </div>

      {staleWarning && (
        <div
          className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
          role="status"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            {staleWarning}. Last updated{' '}
            {lastUpdatedAt ? formatTimestamp(lastUpdatedAt) : 'Unknown'}.
          </span>
        </div>
      )}

      {/* Tabs + Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={view} onValueChange={(next) => handleViewChange(next as SessionViewTab)}>
          <TabsList>
            <TabsTrigger value="active">Active ({counts.active})</TabsTrigger>
            <TabsTrigger value="ended">Ended ({counts.ended})</TabsTrigger>
            <TabsTrigger value="all">All ({counts.total})</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64 sm:w-72">
            <Search className="pointer-events-none absolute top-2 left-2.5 h-4 w-4 text-slate-400" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, session ID, or booking ID..."
              aria-label="Search sessions"
              className="pl-8"
            />
          </div>

          <Select
            value={statusFilter}
            onValueChange={(value) => setStatusFilter(String(value || 'ALL'))}
          >
            <SelectTrigger className="w-52" aria-label="Filter by session status">
              <SelectValue>
                {STATUS_DISPLAY_LABELS[statusFilter] || formatSessionStatus(statusFilter)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {statusOptions.map((code) => (
                <SelectItem key={code} value={code}>
                  {STATUS_DISPLAY_LABELS[code] || formatSessionStatus(code)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  );

  let listContent: React.ReactNode;
  if (isLoading && sessions.length === 0) {
    listContent = (
      <div className="flex h-64 items-center justify-center rounded-xl border border-slate-200 bg-white">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
        <span className="text-sm text-slate-600">Loading sessions...</span>
      </div>
    );
  } else if (isError && sessions.length === 0) {
    const msg =
      (error as any)?.response?.data?.message ||
      (error as Error)?.message ||
      'Unable to fetch sessions from Admin API.';
    listContent = (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800">
        <p className="font-semibold">Failed to load sessions</p>
        <p className="mt-1 text-xs">{String(msg)}</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void refreshNow()}>
          Retry
        </Button>
      </div>
    );
  } else if (sessions.length === 0) {
    const hasActiveFilters = statusFilter !== 'ALL' || Boolean(searchQuery.trim());
    listContent = (
      <div className="rounded-xl border border-slate-200 bg-white p-8">
        <EmptyState
          title={
            hasActiveFilters
              ? 'No sessions match your filters'
              : view === 'active'
                ? 'No active sessions'
                : view === 'ended'
                  ? 'No ended sessions'
                  : 'No sessions recorded yet'
          }
          description={
            hasActiveFilters
              ? 'Try clearing your search term or status filter.'
              : view === 'active'
                ? 'Confirmed or paid pre-start bookings remain excluded until a session actually starts.'
                : 'Completed and cancelled sessions will appear here once recorded.'
          }
        />
        {hasActiveFilters && (
          <div className="mt-2 flex justify-center">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setStatusFilter('ALL');
                setSearchQuery('');
              }}
            >
              Clear filters
            </Button>
          </div>
        )}
      </div>
    );
  } else {
    listContent = (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {isError && (
          <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
            Refresh failed — showing last cached sessions.
          </div>
        )}
        <Table>
          <TableHeader>
            <TableRow className="bg-slate-50/70">
              <TableHead>Session / Ref</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead>Companion</TableHead>
              <TableHead>Service</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Started</TableHead>
              <TableHead>Last Update</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sessions.map((item) => {
              const isSelected =
                selectedSessionId === item.bookingId ||
                selectedSessionId === item.bookingRef ||
                (item.sessionId !== null && selectedSessionId === item.sessionId);
              return (
                <TableRow
                  key={item.bookingId}
                  onClick={() => handleSelectSession(item.bookingId)}
                  data-testid={`session-row-${item.bookingId}`}
                  className={`cursor-pointer transition-colors hover:bg-slate-50 ${
                    isSelected ? 'bg-emerald-50/60 hover:bg-emerald-50' : ''
                  }`}
                >
                  <TableCell className="align-top">
                    <div className="font-mono text-xs font-semibold text-slate-900">
                      {item.sessionId || 'Session ID not recorded'}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500">{item.bookingRef}</div>
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="text-sm font-medium text-slate-900">{item.customer.name}</div>
                    {item.customer.resolutionStatus !== 'RESOLVED' && (
                      <span className="text-[11px] text-amber-700">
                        {item.customer.resolutionStatus === 'DELETED'
                          ? 'Deleted account'
                          : 'Lookup unavailable'}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="text-sm font-medium text-slate-900">{item.companion.name}</div>
                    {item.companion.resolutionStatus !== 'RESOLVED' && (
                      <span className="text-[11px] text-amber-700">
                        {item.companion.resolutionStatus === 'DELETED'
                          ? 'Deleted account'
                          : 'Lookup unavailable'}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="text-sm text-slate-800">{item.service}</div>
                    <div className="text-xs text-slate-500">{item.venueName}</div>
                  </TableCell>
                  <TableCell className="align-top">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={getRowStatusBadgeClass(item.status, item.viewGroup)}
                      >
                        {formatSessionStatus(item.status)}
                      </Badge>
                      {item.sosTriggered && (
                        <Badge
                          variant="outline"
                          className="border-rose-300 bg-rose-100 text-rose-800"
                        >
                          SOS
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="align-top text-xs text-slate-600">
                    {formatTimestamp(item.actualStartTime)}
                  </TableCell>
                  <TableCell className="align-top text-xs text-slate-600">
                    {formatTimestamp(item.lastUpdatedAt)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    );
  }

  return (
    <ListDetailTemplate
      title="Sessions Monitor"
      description="Real-time view of started and ended CoBuddy sessions backed by authoritative server state."
      headerAction={headerAction}
      listControls={listControls}
      listContent={listContent}
      isDetailOpen={Boolean(selectedSessionId)}
      detailPanel={
        <div className="p-4">
          <SessionDetailsPanel
            key={selectedSessionId ?? 'none'}
            session={selectedSession}
            isLoading={isDetailLoading}
            isError={isDetailError}
            errorMessage={
              (detailError as any)?.response?.data?.message ||
              (detailError as Error)?.message ||
              null
            }
            canEndSession={canEndSessions}
            isEndingSession={isEndingSession}
            onEndSession={(id, reason) => endSession({ id, reason })}
            onRetry={() => void refreshNow()}
            onClose={handleCloseDetail}
          />
        </div>
      }
    />
  );
}
