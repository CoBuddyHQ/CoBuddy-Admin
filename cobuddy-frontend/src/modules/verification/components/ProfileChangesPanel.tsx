'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, CheckCircle2, XCircle, Clock } from 'lucide-react';
import axios from '@/lib/api/client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export interface ProfileChangeItem {
  id: string;
  applicantType: 'CUSTOMER' | 'COMPANION';
  applicantId: string;
  applicantName?: string | null;
  applicantPhone?: string | null;
  cityName?: string | null;
  requestedFields: Record<string, string | number>;
  previousSnapshot: Record<string, string | number | null>;
  reason?: string | null;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  reviewNotes?: string | null;
  reviewedByName?: string | null;
  faceMatchStatus?: string | null;
  auditLog?: Array<{ action: string; actor: string; timestamp: string; notes?: string | null }>;
  createdAt: string;
  decidedAt?: string | null;
}

export function ProfileChangesPanel({ canDecide }: { canDecide: boolean }) {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('PENDING_REVIEW');
  const [applicantFilter, setApplicantFilter] = useState('');
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ['verification', 'profile-changes', statusFilter, applicantFilter],
    queryFn: async () => {
      const res = await axios.get<{ data: ProfileChangeItem[] }>('/verification/profile-changes', {
        params: {
          status: statusFilter || undefined,
          applicantType: applicantFilter || undefined,
          pageSize: 30,
        },
      });
      return res.data.data || [];
    },
  });

  const decideMutation = useMutation({
    mutationFn: async (input: {
      id: string;
      decision: 'APPROVED' | 'REJECTED';
      reason?: string;
    }) => {
      const res = await axios.post<{
        data: ProfileChangeItem;
        meta?: { downstreamSynced?: boolean };
        message?: string;
      }>(`/verification/profile-changes/${encodeURIComponent(input.id)}/decision`, {
        decision: input.decision,
        reason: input.reason || undefined,
      });
      return res.data;
    },
    onSuccess: (res) => {
      setErrorMsg(null);
      setFeedback(res.message || 'Decision recorded.');
      void queryClient.invalidateQueries({ queryKey: ['verification'] });
      void queryClient.invalidateQueries({ queryKey: ['companions'] });
      void queryClient.invalidateQueries({ queryKey: ['customers'] });
    },
    onError: (err: any) => {
      setFeedback(null);
      const status = err?.response?.status;
      if (status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['verification', 'profile-changes'] });
      }
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        err?.message ||
        'Unable to submit decision.';
      setErrorMsg(Array.isArray(msg) ? msg.join(', ') : String(msg));
    },
  });

  const items = listQuery.data || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Profile change applicant type"
          className="h-9 rounded-md border bg-background px-3 text-sm"
          value={applicantFilter}
          onChange={(e) => setApplicantFilter(e.target.value)}
        >
          <option value="">All applicants</option>
          <option value="CUSTOMER">Customers</option>
          <option value="COMPANION">Companions</option>
        </select>
        <select
          aria-label="Profile change status"
          className="h-9 rounded-md border bg-background px-3 text-sm"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="PENDING_REVIEW">Pending Review</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="">All statuses</option>
        </select>
        <Button
          variant="outline"
          size="icon"
          aria-label="Refresh profile change requests"
          disabled={listQuery.isFetching}
          onClick={() => void listQuery.refetch()}
        >
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      {feedback ? (
        <p
          role="status"
          className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm"
        >
          {feedback}
        </p>
      ) : null}
      {errorMsg ? (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm"
        >
          {errorMsg}
        </p>
      ) : null}

      {listQuery.isError ? (
        <div role="alert" className="space-y-2 py-4">
          <p className="text-sm">Unable to load profile change requests.</p>
          <Button variant="outline" onClick={() => void listQuery.refetch()}>
            Retry
          </Button>
        </div>
      ) : listQuery.isPending ? (
        <p role="status" className="py-4 text-sm text-muted-foreground">
          Loading profile change requests...
        </p>
      ) : items.length === 0 ? (
        <p role="status" className="py-6 text-sm text-muted-foreground">
          No profile change requests found for the selected filter.
        </p>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const changedKeys = Object.keys(item.requestedFields || {});
            const isPending = item.status === 'PENDING_REVIEW';
            return (
              <div key={item.id} className="rounded-lg border bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold">
                      {item.applicantName || item.applicantId}
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        {item.applicantType} · {item.cityName || 'City unavailable'}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Submitted {new Date(item.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.faceMatchStatus ? (
                      <Badge variant="outline">Face match: {item.faceMatchStatus}</Badge>
                    ) : null}
                    <Badge
                      variant={
                        item.status === 'APPROVED'
                          ? 'default'
                          : item.status === 'REJECTED'
                            ? 'destructive'
                            : 'secondary'
                      }
                    >
                      {item.status === 'PENDING_REVIEW' ? (
                        <Clock className="mr-1 h-3 w-3" />
                      ) : item.status === 'APPROVED' ? (
                        <CheckCircle2 className="mr-1 h-3 w-3" />
                      ) : (
                        <XCircle className="mr-1 h-3 w-3" />
                      )}
                      {item.status.replace('_', ' ')}
                    </Badge>
                  </div>
                </div>

                {item.reason ? (
                  <p className="text-sm text-muted-foreground">Applicant note: {item.reason}</p>
                ) : null}

                <div className="grid gap-2 md:grid-cols-2">
                  {changedKeys.map((field) => {
                    const prevVal = item.previousSnapshot?.[field];
                    const nextVal = item.requestedFields?.[field];
                    const isPhoto = field === 'photoUrl';
                    const prevUrl = typeof prevVal === 'string' ? prevVal.trim() : '';
                    const nextUrl = typeof nextVal === 'string' ? nextVal.trim() : '';
                    return (
                      <div key={field} className="rounded-md border p-3 text-sm space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium capitalize">{field}</span>
                          <Badge variant="outline" className="text-[10px]">
                            Changed
                          </Badge>
                        </div>
                        {isPhoto ? (
                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1">
                              <div className="text-[11px] text-muted-foreground">
                                Current approved
                              </div>
                              {/^https?:\/\/|^\//i.test(prevUrl) ? (
                                <a href={prevUrl} target="_blank" rel="noopener noreferrer">
                                  <img
                                    src={prevUrl}
                                    alt="Current approved profile"
                                    referrerPolicy="no-referrer"
                                    className="h-28 w-full rounded border object-cover bg-muted"
                                  />
                                </a>
                              ) : (
                                <div className="flex h-28 items-center justify-center rounded border bg-muted text-xs text-muted-foreground">
                                  None
                                </div>
                              )}
                            </div>
                            <div className="space-y-1">
                              <div className="text-[11px] font-medium">Requested photo</div>
                              {/^https?:\/\/|^\//i.test(nextUrl) ? (
                                <a href={nextUrl} target="_blank" rel="noopener noreferrer">
                                  <img
                                    src={nextUrl}
                                    alt="Requested profile"
                                    referrerPolicy="no-referrer"
                                    className="h-28 w-full rounded border border-amber-500/50 object-cover bg-muted"
                                  />
                                </a>
                              ) : (
                                <div className="flex h-28 items-center justify-center rounded border bg-muted text-xs text-muted-foreground">
                                  Unavailable
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="text-xs text-muted-foreground">
                              Current approved: {String(prevVal ?? '—')}
                            </div>
                            <div className="text-xs font-medium text-foreground">
                              Requested: {String(nextVal ?? '—')}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>

                {Array.isArray(item.auditLog) && item.auditLog.length > 0 ? (
                  <div className="rounded-md bg-muted/40 p-2.5 space-y-1">
                    <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                      Review History
                    </div>
                    {item.auditLog.slice(-4).map((ev, idx) => (
                      <div key={idx} className="text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">{ev.action}</span> ·{' '}
                        {ev.actor} · {new Date(ev.timestamp).toLocaleString()}
                        {ev.notes ? ` — ${ev.notes}` : ''}
                      </div>
                    ))}
                  </div>
                ) : null}

                {item.reviewNotes ? (
                  <p className="text-xs text-muted-foreground">
                    Decision note ({item.reviewedByName || 'Reviewer'}): {item.reviewNotes}
                  </p>
                ) : null}

                {isPending && canDecide ? (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t">
                    <input
                      type="text"
                      className="h-9 flex-1 min-w-[200px] rounded-md border bg-background px-3 text-sm"
                      placeholder="Review note / required reason for decline"
                      value={rejectReason[item.id] ?? ''}
                      onChange={(e) =>
                        setRejectReason((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                    />
                    <Button
                      size="sm"
                      disabled={decideMutation.isPending}
                      onClick={() =>
                        decideMutation.mutate({
                          id: item.id,
                          decision: 'APPROVED',
                          reason: rejectReason[item.id]?.trim() || undefined,
                        })
                      }
                    >
                      Approve Change
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={decideMutation.isPending || !(rejectReason[item.id] || '').trim()}
                      onClick={() =>
                        decideMutation.mutate({
                          id: item.id,
                          decision: 'REJECTED',
                          reason: rejectReason[item.id].trim(),
                        })
                      }
                    >
                      Decline (Keep Old Identity)
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
