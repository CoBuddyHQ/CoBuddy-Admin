'use client';

import { use } from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useCompanionDetail } from '@/modules/companions/hooks/useCompanions';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react';
import { ApplicantReviewPanel } from '@/modules/verification/components/ApplicantReviewPanel';

export default function CompanionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const {
    companion,
    isLoading,
    isError,
    refetch,
    trustScoreHistory,
    trustScoreLoading,
    trustScoreError,
    refetchTrustScore,
    sessionHistory,
    sessionsLoading,
    sessionsError,
    refetchSessions,
    earnings,
    earningsLoading,
    earningsError,
    refetchEarnings,
    updateStatus,
    isUpdating,
    lastSyncResult,
  } = useCompanionDetail(id);

  if (isLoading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-2 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span>Loading companion details...</span>
      </div>
    );
  }
  if (isError) {
    return (
      <div
        role="alert"
        className="flex min-h-64 flex-col items-center justify-center gap-3 text-center"
      >
        <AlertTriangle className="h-6 w-6 text-destructive" />
        <p className="text-sm text-destructive">Unable to load companion details.</p>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
          <Button variant="ghost" render={<Link href="/companions" />}>
            Back to Directory
          </Button>
        </div>
      </div>
    );
  }
  if (!companion) {
    return (
      <div className="space-y-3 py-8">
        <p className="text-sm text-muted-foreground">Companion not found.</p>
        <Button variant="outline" render={<Link href="/companions" />}>
          Back to Directory
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Companion: ${companion.name}`}
        description="Account status, KYC verification, 30-minute live presence, and performance history."
        action={
          <Button variant="outline" render={<Link href="/companions" />}>
            Back to Directory
          </Button>
        }
      />

      {lastSyncResult?.syncStatus && lastSyncResult.syncStatus !== 'SYNCED' && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200"
        >
          <strong>Sync status: {lastSyncResult.syncStatus}</strong> —{' '}
          {lastSyncResult.syncError || 'Saved locally and queued in durable outbox for retry.'}
        </div>
      )}

      <Tabs defaultValue="profile" className="flex-1 flex flex-col min-h-0">
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="profile">Profile &amp; Presence</TabsTrigger>
          <TabsTrigger value="review-evidence">KYC, Photos &amp; Evidence</TabsTrigger>
          <TabsTrigger value="trust-score">Trust Score History</TabsTrigger>
          <TabsTrigger value="sessions">Session History</TabsTrigger>
          <TabsTrigger value="earnings">Earnings Breakdown</TabsTrigger>
          <TabsTrigger value="actions">Account Actions</TabsTrigger>
        </TabsList>

        <TabsContent value="review-evidence" className="flex-1 overflow-auto pt-4">
          <ApplicantReviewPanel applicantType="COMPANION" applicantId={id} />
        </TabsContent>

        <TabsContent value="profile" className="flex-1 overflow-auto pt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Profile Details</CardTitle>
              <CardDescription>
                Verification changes must be made via the evidence-based Verification Queue.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <div className="text-xs text-muted-foreground">ID</div>
                <div className="font-mono text-xs break-all mt-0.5">{companion.id}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Name</div>
                <div className="font-medium mt-0.5">{companion.name}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">City</div>
                <div className="font-medium mt-0.5">{companion.cityName || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Email</div>
                <div className="font-medium mt-0.5 break-all">{companion.email || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Phone</div>
                <div className="font-medium mt-0.5">{companion.phone}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Account Status</div>
                <Badge
                  className="mt-1"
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
              </div>
              <div>
                <div className="text-xs text-muted-foreground">KYC Verification</div>
                <div className="flex items-center gap-2 mt-1">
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
                  <Link
                    href="/verification"
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> Open Queue
                  </Link>
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Live Presence</div>
                <div className="mt-1 flex flex-col gap-0.5">
                  <Badge variant="outline" className="w-fit">
                    {companion.effectivePresence}
                  </Badge>
                  <span className="text-[11px] text-muted-foreground">
                    Online: {String(companion.isOnline)} · Available:{' '}
                    {String(companion.isAvailable)}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Last Presence Update</div>
                <div className="text-sm mt-0.5">
                  {companion.lastSeenAt
                    ? new Date(companion.lastSeenAt).toLocaleString('en-IN')
                    : 'Never recorded'}
                  {companion.isPresenceStale ? ' (Stale >30m)' : ''}
                </div>
                {companion.presenceReason && (
                  <div className="text-[11px] text-muted-foreground">
                    Reason: {companion.presenceReason}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="trust-score" className="flex-1 overflow-auto pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Trust Score: {companion.trustScore}/100</CardTitle>
              <CardDescription>History of trust score adjustments.</CardDescription>
            </CardHeader>
            <CardContent>
              {trustScoreLoading ? (
                <div className="py-6 text-sm text-muted-foreground">Loading history...</div>
              ) : trustScoreError ? (
                <div role="alert" className="py-6 flex items-center justify-between gap-3">
                  <span className="text-sm text-destructive">
                    Failed to load trust score history.
                  </span>
                  <Button variant="outline" size="sm" onClick={() => void refetchTrustScore()}>
                    Retry
                  </Button>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Old Score</TableHead>
                      <TableHead>New Score</TableHead>
                      <TableHead>Reason</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(trustScoreHistory ?? []).length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center text-muted-foreground py-6">
                          No trust score history recorded.
                        </TableCell>
                      </TableRow>
                    ) : (
                      trustScoreHistory!.map((entry) => (
                        <TableRow key={entry.id}>
                          <TableCell>{entry.date}</TableCell>
                          <TableCell>{entry.oldScore}</TableCell>
                          <TableCell>{entry.newScore}</TableCell>
                          <TableCell>{entry.reason}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sessions" className="flex-1 overflow-auto pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Session History</CardTitle>
              <CardDescription>Past bookings and sessions.</CardDescription>
            </CardHeader>
            <CardContent>
              {sessionsLoading ? (
                <div className="py-6 text-sm text-muted-foreground">Loading sessions...</div>
              ) : sessionsError ? (
                <div role="alert" className="py-6 flex items-center justify-between gap-3">
                  <span className="text-sm text-destructive">Failed to load session history.</span>
                  <Button variant="outline" size="sm" onClick={() => void refetchSessions()}>
                    Retry
                  </Button>
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Activity</TableHead>
                      <TableHead>Duration (mins)</TableHead>
                      <TableHead>Earnings</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(sessionHistory ?? []).length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center text-muted-foreground py-6">
                          No sessions recorded.
                        </TableCell>
                      </TableRow>
                    ) : (
                      sessionHistory!.map((session) => (
                        <TableRow key={session.id}>
                          <TableCell>{session.date}</TableCell>
                          <TableCell>{session.customerName}</TableCell>
                          <TableCell>{session.activity}</TableCell>
                          <TableCell>{session.durationMins}</TableCell>
                          <TableCell>₹{session.earnings}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="earnings" className="flex-1 overflow-auto pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Earnings Breakdown</CardTitle>
              <CardDescription>Financial summary of companion&apos;s earnings.</CardDescription>
            </CardHeader>
            <CardContent>
              {earningsLoading ? (
                <div className="py-6 text-sm text-muted-foreground">Loading earnings...</div>
              ) : earningsError ? (
                <div role="alert" className="py-6 flex items-center justify-between gap-3">
                  <span className="text-sm text-destructive">
                    Failed to load earnings breakdown.
                  </span>
                  <Button variant="outline" size="sm" onClick={() => void refetchEarnings()}>
                    Retry
                  </Button>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="border rounded-md p-4 bg-muted/40">
                    <div className="text-sm text-muted-foreground">Base Earnings</div>
                    <div className="text-2xl font-bold mt-1">
                      ₹{(earnings?.baseEarnings ?? 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="border rounded-md p-4 bg-muted/40">
                    <div className="text-sm text-muted-foreground">Bonus Earnings</div>
                    <div className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                      ₹{(earnings?.bonusEarnings ?? 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="border rounded-md p-4 bg-muted/40">
                    <div className="text-sm text-muted-foreground">Platform Fee Deducted</div>
                    <div className="text-2xl font-bold text-destructive mt-1">
                      ₹{(earnings?.platformFeeDeducted ?? 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                  <div className="border rounded-md p-4 bg-primary text-primary-foreground">
                    <div className="text-sm opacity-90">Total Net Earnings</div>
                    <div className="text-2xl font-bold mt-1">
                      ₹{(earnings?.totalNet ?? 0).toLocaleString('en-IN')}
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="actions" className="flex-1 overflow-auto pt-4">
          <Card>
            <CardHeader>
              <CardTitle>Account Actions</CardTitle>
              <CardDescription>
                Account status updates are persisted locally and dispatched through the durable
                outbox.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-3">
                <Button
                  variant="outline"
                  onClick={() => updateStatus('ACTIVE')}
                  disabled={companion.status === 'ACTIVE' || isUpdating}
                >
                  Set Active
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => updateStatus('SUSPENDED')}
                  disabled={companion.status === 'SUSPENDED' || isUpdating}
                >
                  Suspend Account
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => updateStatus('BANNED')}
                  disabled={companion.status === 'BANNED' || isUpdating}
                >
                  Ban Account
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
