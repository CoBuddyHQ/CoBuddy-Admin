'use client';

import { useMemo, useState } from 'react';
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
import { Ban, CheckCircle, Loader2, Search } from 'lucide-react';
import Link from 'next/link';
import { useAuthStore } from '@/store/authStore';
import type { CompanionRecord } from '@/modules/companions/types';

export default function CompanionsPage() {
  const { companions, isLoading, updateStatus } = useCompanions();
  const canManage = useAuthStore((state) =>
    state.user?.roles.some((role) => ['SUPER_ADMIN', 'MODERATOR', 'SUPPORT_LEAD'].includes(role)),
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED' | 'BANNED'>(
    'ALL',
  );
  const [pendingAction, setPendingAction] = useState<{
    companion: CompanionRecord;
    nextStatus: 'ACTIVE' | 'SUSPENDED';
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companions.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
      );
    });
  }, [companions, search, statusFilter]);

  if (isLoading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-2 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span>Loading companions...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Companion Directory"
        description="Search companions, review trust scores, and manage account status."
      />

      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>All Companions</CardTitle>
            <CardDescription>
              Showing {filtered.length} of {companions.length} companion(s).
            </CardDescription>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, phone, email, ID..."
                className="pl-9"
                aria-label="Search companions"
              />
            </div>
            <div className="flex gap-1 flex-wrap">
              {(['ALL', 'ACTIVE', 'SUSPENDED', 'BANNED'] as const).map((status) => (
                <Button
                  key={status}
                  size="sm"
                  variant={statusFilter === status ? 'default' : 'outline'}
                  onClick={() => setStatusFilter(status)}
                >
                  {status === 'ALL' ? 'All' : status}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table className="w-full min-w-[960px]">
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[160px]">Companion</TableHead>
                <TableHead className="min-w-[140px]">Contact</TableHead>
                <TableHead className="min-w-[100px]">Joined</TableHead>
                <TableHead className="min-w-[100px]">Verification</TableHead>
                <TableHead className="min-w-[110px]">Trust Score</TableHead>
                <TableHead className="min-w-[70px]">Sessions</TableHead>
                <TableHead className="min-w-[80px]">Earnings</TableHead>
                <TableHead className="min-w-[90px]">Status</TableHead>
                <TableHead className="min-w-[110px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((companion) => (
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
                      className="text-xs text-muted-foreground truncate max-w-[170px]"
                      title={companion.id}
                    >
                      {companion.id}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">{companion.email}</div>
                    <div className="text-xs text-muted-foreground">{companion.phone}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {companion.joinDate && !Number.isNaN(Date.parse(companion.joinDate))
                      ? new Date(companion.joinDate).toLocaleDateString('en-IN')
                      : companion.joinDate || '—'}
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
                          className={`h-full ${companion.trustScore >= 80 ? 'bg-emerald-500' : companion.trustScore >= 50 ? 'bg-amber-500' : 'bg-destructive'}`}
                          style={{ width: `${Math.max(0, Math.min(100, companion.trustScore))}%` }}
                        />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{companion.totalSessions}</TableCell>
                  <TableCell>₹{companion.totalEarnings.toLocaleString('en-IN')}</TableCell>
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
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {canManage ? (
                        companion.status === 'ACTIVE' ? (
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => setPendingAction({ companion, nextStatus: 'SUSPENDED' })}
                            title="Suspend Companion"
                          >
                            <Ban className="h-4 w-4 mr-1" /> Suspend
                          </Button>
                        ) : (
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => setPendingAction({ companion, nextStatus: 'ACTIVE' })}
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
          {filtered.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No companions match your current filter.
            </p>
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
                ? `${pendingAction?.companion.name || 'This companion'} will be signed out and hidden from discovery until restored.`
                : `${pendingAction?.companion.name || 'This companion'} will regain access to the KoBuddy Companion app.`}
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
