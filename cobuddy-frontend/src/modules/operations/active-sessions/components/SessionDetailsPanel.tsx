'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { formatSessionStatus } from '../session-realtime';
import type { SessionDetails } from '../types';
import { AlertTriangle, CheckCircle2, Clock, Loader2, ShieldAlert, User, X } from 'lucide-react';

interface SessionDetailsPanelProps {
  session: SessionDetails | null;
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string | null;
  canEndSession: boolean;
  isEndingSession: boolean;
  onEndSession: (id: string, reason: string) => Promise<unknown>;
  onRetry?: () => void;
  onClose?: () => void;
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Not recorded';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'Not recorded';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getStatusBadgeClass(status: string, viewGroup: string): string {
  if (status === 'IN_PROGRESS') return 'bg-emerald-50 text-emerald-700 border-emerald-200';
  if (status === 'EXTENDED') return 'bg-amber-50 text-amber-700 border-amber-200';
  if (status === 'COMPLETED') return 'bg-slate-100 text-slate-700 border-slate-200';
  if (viewGroup === 'ENDED') return 'bg-rose-50 text-rose-700 border-rose-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function SessionDetailsPanel({
  session,
  isLoading,
  isError,
  errorMessage,
  canEndSession,
  isEndingSession,
  onEndSession,
  onRetry,
  onClose,
}: SessionDetailsPanelProps) {
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [endReason, setEndReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  if (isLoading && !session) {
    return (
      <div className="flex h-64 flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
        <span className="text-sm font-medium">Loading session details...</span>
      </div>
    );
  }

  if (isError && !session) {
    return (
      <div className="space-y-3 p-2">
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {errorMessage || 'Failed to load session details.'}
        </div>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        )}
      </div>
    );
  }

  if (!session) {
    return (
      <div className="py-12 text-center text-sm text-slate-500">
        Select a session from the list to inspect full booking references, timings, and timeline.
      </div>
    );
  }

  const handleConfirmEnd = async () => {
    const cleanReason = endReason.trim();
    if (!cleanReason) {
      setActionError('Please enter a brief operational reason before ending this session.');
      return;
    }
    setActionError(null);
    try {
      await onEndSession(session.bookingId, cleanReason);
      setConfirmEndOpen(false);
      setEndReason('');
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Unable to end session right now. Please refresh and retry.';
      setActionError(String(msg));
    }
  };

  return (
    <div className="space-y-5" data-testid="session-details-panel">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant="outline"
              className={getStatusBadgeClass(session.status, session.viewGroup)}
            >
              {formatSessionStatus(session.status)}
            </Badge>
            {session.sosTriggered && (
              <Badge variant="outline" className="border-red-300 bg-red-100 text-red-800">
                <ShieldAlert className="mr-1 h-3 w-3" /> SOS Triggered
              </Badge>
            )}
          </div>
          <h3 className="text-base font-bold text-slate-900">
            {session.customer.name} &harr; {session.companion.name}
          </h3>
          <p className="text-xs text-slate-500">
            {session.service} &bull; {session.venueName}
            {session.venueCity ? ` (${session.venueCity})` : ''}
          </p>
        </div>
        {onClose && (
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close session panel">
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      {(session.customer.resolutionStatus !== 'RESOLVED' ||
        session.companion.resolutionStatus !== 'RESOLVED') && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            One or more participant profiles could not be resolved live (deleted or upstream lookup
            unavailable). Support IDs below identify the authoritative accounts without guessing.
          </span>
        </div>
      )}

      {/* Support Identifiers */}
      <Card className="border-slate-200 bg-slate-50/70 p-3.5 shadow-none">
        <div className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase">
          Support Identifiers
        </div>
        <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Session ID</dt>
            <dd className="font-mono font-medium break-all text-slate-900">
              {session.sessionId || 'Not recorded'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Booking Reference</dt>
            <dd className="font-mono font-medium break-all text-slate-900">{session.bookingRef}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Booking ID</dt>
            <dd className="font-mono break-all text-slate-700">{session.bookingId}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Customer ID ({session.customer.resolutionStatus})</dt>
            <dd className="font-mono break-all text-slate-700">
              {session.customer.id || 'Not recorded'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Companion ID ({session.companion.resolutionStatus})</dt>
            <dd className="font-mono break-all text-slate-700">
              {session.companion.id || 'Not recorded'}
            </dd>
          </div>
          {(session.customerSessionId || session.companionSessionId) && (
            <div>
              <dt className="text-slate-500">Customer / Companion Session IDs</dt>
              <dd className="font-mono break-all text-slate-700">
                {session.customerSessionId || '—'} / {session.companionSessionId || '—'}
              </dd>
            </div>
          )}
        </dl>
      </Card>

      {/* Timing & Outcome */}
      <Card className="border-slate-200 p-3.5 shadow-none">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">
          <Clock className="h-3.5 w-3.5" /> Timing &amp; Outcome
        </div>
        <dl className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Scheduled Window</dt>
            <dd className="font-medium text-slate-800">
              {formatTimestamp(session.scheduledStart)}
              <span className="block text-[11px] font-normal text-slate-500">
                to {formatTimestamp(session.scheduledEnd)} ({session.scheduledDurationMins} mins)
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Actual Start Time</dt>
            <dd className="font-medium text-slate-800">
              {formatTimestamp(session.actualStartTime)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">End Time</dt>
            <dd className="font-medium text-slate-800">
              {session.viewGroup === 'ENDED' ? formatTimestamp(session.actualEndTime) : 'Active'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Actual Duration</dt>
            <dd className="font-medium text-slate-800">
              {session.actualDurationMins !== null
                ? `${session.actualDurationMins} mins`
                : 'Not recorded'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Ended By</dt>
            <dd className="font-semibold text-slate-900" data-testid="session-ended-by">
              {session.viewGroup === 'ENDED' ? session.endedBy.actorLabel : 'Session active'}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Last Updated</dt>
            <dd className="font-medium text-slate-800">{formatTimestamp(session.lastUpdatedAt)}</dd>
          </div>
          {session.endedBy.reason && (
            <div className="sm:col-span-2">
              <dt className="text-slate-500">End / Cancellation Reason</dt>
              <dd className="rounded bg-slate-50 px-2 py-1.5 text-slate-800">
                {session.endedBy.reason}
              </dd>
            </div>
          )}
        </dl>
      </Card>

      {/* Authorized Admin End Session Control */}
      {session.viewGroup === 'ACTIVE' && canEndSession && (
        <div className="rounded-lg border border-rose-200 bg-rose-50/60 p-3.5">
          {!confirmEndOpen ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-rose-900">
                <span className="font-semibold">Emergency / Ops Termination</span>
                <span className="block text-rose-700">
                  Records Admin audit attribution and stops live telemetry sharing.
                </span>
              </div>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  setActionError(null);
                  setConfirmEndOpen(true);
                }}
              >
                End Session
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              <Label htmlFor="admin-end-reason" className="text-xs font-semibold text-rose-900">
                Reason for ending session
              </Label>
              <Textarea
                id="admin-end-reason"
                rows={2}
                value={endReason}
                onChange={(e) => setEndReason(e.target.value)}
                placeholder="e.g., Both participants confirmed off-app completion / safety intervention"
                className="bg-white text-xs"
              />
              {actionError && <p className="text-xs font-medium text-rose-700">{actionError}</p>}
              <div className="flex items-center gap-2">
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={isEndingSession}
                  onClick={() => void handleConfirmEnd()}
                >
                  {isEndingSession ? 'Ending...' : 'Confirm End Session'}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={isEndingSession}
                  onClick={() => {
                    setConfirmEndOpen(false);
                    setActionError(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Timeline */}
      <div>
        <div className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">
          <CheckCircle2 className="h-3.5 w-3.5" /> Start-to-End Timeline
        </div>
        {session.timeline && session.timeline.length > 0 ? (
          <ol className="space-y-2.5 border-l-2 border-slate-200 pl-3.5">
            {session.timeline.map((entry) => (
              <li key={entry.id} className="relative text-xs">
                <span className="absolute top-1.5 -left-[19px] h-2 w-2 rounded-full bg-slate-400" />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{entry.label}</span>
                  <span className="text-[11px] text-slate-500">
                    {formatTimestamp(entry.timestamp)}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3 w-3" /> Actor: {entry.actorLabel}
                  </span>
                  {entry.note && <span className="text-slate-500">&bull; {entry.note}</span>}
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-xs text-slate-500">No session timeline events recorded yet.</p>
        )}
      </div>
    </div>
  );
}
