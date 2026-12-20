'use client';

import { useMemo, useState } from 'react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useCustomers } from '@/modules/customers/hooks/useCustomers';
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
import { ShieldAlert, Ban, CheckCircle, Search, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { PaginationControls } from '@/components/ui/pagination-controls';
import { useAuthStore } from '@/store/authStore';
import type { CustomerRecord } from '@/modules/customers/types';

export default function CustomersPage() {
  const { customers, isLoading, updateStatus, meta, page, setPage, isError, refetch } =
    useCustomers();
  const canManage = useAuthStore((state) =>
    state.user?.roles.some((role) => ['SUPER_ADMIN', 'MODERATOR', 'SUPPORT_LEAD'].includes(role)),
  );
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED' | 'BANNED'>(
    'ALL',
  );
  const [pendingAction, setPendingAction] = useState<{
    customer: CustomerRecord;
    nextStatus: 'ACTIVE' | 'SUSPENDED';
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.id.toLowerCase().includes(q)
      );
    });
  }, [customers, search, statusFilter]);

  if (isLoading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-2 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span>Loading customers...</span>
      </div>
    );
  }
  if (isError) {
    return (
      <div
        role="alert"
        className="flex min-h-64 flex-col items-center justify-center gap-3 text-center"
      >
        <p className="text-sm text-destructive">Could not load customers.</p>
        <Button onClick={() => void refetch()}>Retry</Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Directory"
        description="Search, inspect verification status, and manage customer accounts across the platform."
      />

      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>All Customers</CardTitle>
            <CardDescription>
              Showing {filtered.length} of {customers.length} customer(s) on this page.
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
                aria-label="Search customers"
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
          <Table className="min-w-[950px]">
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-[180px]">Customer</TableHead>
                <TableHead className="min-w-[160px]">Contact</TableHead>
                <TableHead className="min-w-[130px]">Joined</TableHead>
                <TableHead className="min-w-[110px]">Verification</TableHead>
                <TableHead className="min-w-[90px]">Bookings</TableHead>
                <TableHead className="min-w-[90px]">Wallet</TableHead>
                <TableHead className="min-w-[120px]">Status / Flags</TableHead>
                <TableHead className="min-w-[120px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((customer) => (
                <TableRow key={customer.id}>
                  <TableCell>
                    <Link
                      href={`/customers/${customer.id}`}
                      className="font-medium hover:underline text-primary"
                    >
                      {customer.name}
                    </Link>
                    <div
                      className="text-xs text-muted-foreground truncate max-w-[180px]"
                      title={customer.id}
                    >
                      {customer.id}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">{customer.email}</div>
                    <div className="text-xs text-muted-foreground">{customer.phone}</div>
                  </TableCell>
                  <TableCell>{customer.joinDate}</TableCell>
                  <TableCell>
                    <Badge
                      variant={
                        customer.verificationStatus === 'VERIFIED'
                          ? 'default'
                          : customer.verificationStatus === 'REJECTED'
                            ? 'destructive'
                            : 'secondary'
                      }
                    >
                      {customer.verificationStatus}
                    </Badge>
                  </TableCell>
                  <TableCell>{customer.totalBookings}</TableCell>
                  <TableCell>₹{customer.walletBalance.toLocaleString('en-IN')}</TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1 items-start">
                      <Badge
                        variant={
                          customer.status === 'ACTIVE'
                            ? 'outline'
                            : customer.status === 'BANNED'
                              ? 'destructive'
                              : 'secondary'
                        }
                      >
                        {customer.status}
                      </Badge>
                      {customer.flags > 0 && (
                        <div className="text-xs text-destructive flex items-center gap-1">
                          <ShieldAlert className="h-3 w-3" /> {customer.flags} Flags
                        </div>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      {canManage ? (
                        customer.status === 'ACTIVE' ? (
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => setPendingAction({ customer, nextStatus: 'SUSPENDED' })}
                            title="Suspend User"
                          >
                            <Ban className="h-4 w-4 mr-1" /> Suspend
                          </Button>
                        ) : (
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => setPendingAction({ customer, nextStatus: 'ACTIVE' })}
                            title="Restore User"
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
              No customers match your current filter.
            </p>
          )}
          <PaginationControls meta={meta} page={page} onPageChange={setPage} />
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
                ? 'Suspend Customer Account?'
                : 'Restore Customer Account?'}
            </DialogTitle>
            <DialogDescription>
              {pendingAction?.nextStatus === 'SUSPENDED'
                ? `${pendingAction?.customer.name} will be signed out and blocked from booking until restored.`
                : `${pendingAction?.customer.name} will regain access to the KoBuddy Customer app.`}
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
                    id: pendingAction.customer.id,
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
