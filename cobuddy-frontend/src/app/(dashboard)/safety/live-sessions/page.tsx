'use client';

import { useState } from 'react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { hasPermission } from '@/lib/auth/permissions';
import {
  SessionDetailsPanel,
  formatTimestamp,
} from '@/modules/operations/active-sessions/components/SessionDetailsPanel';
import { formatSessionStatus } from '@/modules/operations/active-sessions/session-realtime';
import { useLiveSessions } from '@/modules/safety/live-sessions/hooks/useLiveSessions';
import { useAuthStore } from '@/store/authStore';
import {
  AlertTriangle,
  Clock,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';

export default function LiveSessionsPage() {
  const user = useAuthStore((state) => state.user);
  const canViewLiveSafety = user ? hasPermission(user.roles, 'live-sessions') : true;
  const canEndSessions = user ? hasPermission(user.roles, 'active-sessions') : false;

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const {
    sessions,
    isLoading,
    isError,
    error,
    refetch,
    selectedSession,
    isDetailLoading,
    isDetailError,
    detailError,
    connectionState,
    lastUpdatedAt,
    staleWarning,
    flagSession,
    isFlagging,
    resolveSos,
    isResolvingSos,
    endSession,
    isEndingSession,
  } = useLiveSessions(selectedSessionId, { enabled: canViewLiveSafety });

  if (user && !canViewLiveSafety) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
        Access Restricted: Your Admin role does not include Safety Live Sessions permissions.
      </div>
    );
  }

  const qLower = searchTerm.trim().toLowerCase();
  const activeSessions = qLower
    ? sessions.filter((s) =>
        [s.customerName, s.companionName, s.sessionId, s.bookingRef, s.id, s.service, s.venueName]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(qLower),
      )
    : sessions;
  const sosCount = activeSessions.filter((s) => s.sosTriggered).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Live Safety Monitor"
        description="Realtime safety oversight of currently started sessions without exposing private contact details or raw GPS by default."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div
              data-testid="safety-realtime-badge"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                connectionState === 'live'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                  : connectionState === 'error'
                    ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300'
                    : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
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
            <span className="text-xs text-slate-500">
              Last updated {lastUpdatedAt ? formatTimestamp(lastUpdatedAt) : 'Not loaded'}
            </span>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Refresh
            </Button>
          </div>
        }
      />

      {staleWarning && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{staleWarning}</span>
        </div>
      )}

      {/* Safety Summary Strip */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="border-emerald-100 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-emerald-700 uppercase dark:text-emerald-300">
                  Started Sessions
                </p>
                <h3 className="mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-100">
                  {activeSessions.length}
                </h3>
              </div>
              <ShieldCheck className="h-8 w-8 text-emerald-600 opacity-80 dark:text-emerald-400" />
            </div>
          </CardContent>
        </Card>

        <Card
          className={
            sosCount > 0
              ? 'border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40'
              : 'border-border bg-muted/40'
          }
        >
          <CardContent className="pt-5">
            <div className="flex items-center justify-between">
              <div>
                <p
                  className={`text-xs font-medium uppercase ${
                    sosCount > 0 ? 'text-red-700 dark:text-red-300' : 'text-muted-foreground'
                  }`}
                >
                  Active SOS Alerts
                </p>
                <h3
                  className={`mt-1 text-2xl font-bold ${
                    sosCount > 0 ? 'text-red-900 dark:text-red-200' : 'text-foreground'
                  }`}
                >
                  {sosCount}
                </h3>
              </div>
              <ShieldAlert
                className={`h-8 w-8 ${
                  sosCount > 0
                    ? 'animate-pulse text-red-600 dark:text-red-400'
                    : 'text-muted-foreground'
                }`}
              />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardContent className="pt-5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Filter by name, session ID, or booking..."
                aria-label="Filter live safety sessions"
                className="pl-8"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Live Sessions Feed */}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <div className="border-b border-border bg-muted/50 px-5 py-3">
          <h2 className="text-sm font-semibold text-foreground">Active Sessions Queue</h2>
        </div>

        {isLoading ? (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
            <span className="ml-2 text-sm text-muted-foreground">
              Loading active safety sessions...
            </span>
          </div>
        ) : isError ? (
          <div className="m-5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            <p className="font-semibold">Unable to load live sessions</p>
            <p className="mt-1 text-xs">
              {String((error as any)?.response?.data?.message || (error as Error)?.message || '')}
            </p>
            <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        ) : activeSessions.length === 0 ? (
          <div className="py-12 text-center">
            <ShieldCheck className="mx-auto mb-3 h-12 w-12 text-emerald-500 opacity-60" />
            <p className="font-medium text-foreground">No active started sessions in your scope</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Only started sessions appear here; ended sessions move to the Ended view in
              Operations.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {activeSessions.map((session) => (
              <div
                key={session.id}
                className={`flex flex-col justify-between gap-4 p-5 transition-colors sm:flex-row sm:items-center ${
                  session.sosTriggered ? 'bg-red-50/60 dark:bg-red-950/30' : 'hover:bg-muted/40'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedSessionId(session.id)}
                      className="font-mono text-xs font-semibold text-emerald-700 underline-offset-2 hover:underline dark:text-emerald-400"
                    >
                      {session.sessionId || session.bookingRef}
                    </button>
                    <Badge
                      variant="outline"
                      className={
                        session.status === 'EXTENDED'
                          ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                      }
                    >
                      {formatSessionStatus(session.status)}
                    </Badge>
                    {session.sosTriggered ? (
                      <Badge variant="destructive">ACTIVE SOS</Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      >
                        Safe
                      </Badge>
                    )}
                    <Badge variant="outline" className="border-border text-muted-foreground">
                      {session.telemetryStatusLabel}
                    </Badge>
                  </div>

                  <div className="text-sm font-medium text-foreground">
                    {session.customerName} &harr; {session.companionName}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                    <span>{session.service}</span>
                    <span className="flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {session.venueName}
                      {session.venueCity ? ` (${session.venueCity})` : ''}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      Started: {formatTimestamp(session.actualStartTime)}
                    </span>
                    <span>Updated: {formatTimestamp(session.lastUpdatedAt)}</span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedSessionId(session.id)}
                  >
                    Details
                  </Button>
                  {session.sosTriggered ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => resolveSos(session.id)}
                      disabled={isResolvingSos}
                      className="border-emerald-500 text-emerald-700 hover:bg-emerald-50"
                    >
                      Resolve SOS
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => flagSession(session.id)}
                      disabled={isFlagging}
                      className="border-amber-200 text-amber-700 hover:bg-amber-50"
                    >
                      <AlertTriangle className="mr-1.5 h-3.5 w-3.5" />
                      Safety Check
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog
        open={Boolean(selectedSessionId)}
        onOpenChange={(open) => {
          if (!open) setSelectedSessionId(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Session Details</DialogTitle>
          </DialogHeader>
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
            onRetry={() => void refetch()}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
