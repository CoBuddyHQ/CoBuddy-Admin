'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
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
import {
  AlertTriangle,
  Ban,
  CheckCircle,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { PaginationControls } from '@/components/ui/pagination-controls';
import { useAuthStore } from '@/store/authStore';
import type { CustomerRecord } from '@/modules/customers/types';

type StatusFilter = 'ALL' | 'ACTIVE' | 'SUSPENDED' | 'BANNED';
type VerificationFilter = 'ALL' | 'VERIFIED' | 'PENDING' | 'REJECTED';

export default function CustomersPage() {
  const canManage = useAuthStore((state) =>
    state.user?.roles.some((role) => ['SUPER_ADMIN', 'MODERATOR', 'SUPPORT_LEAD'].includes(role)),
  );
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [verificationFilter, setVerificationFilter] = useState<VerificationFilter>('ALL');
  const [pendingAction, setPendingAction] = useState<{
    customer: CustomerRecord;
    nextStatus: 'ACTIVE' | 'SUSPENDED';
  } | null>(null);

  const {
    customers,
    isLoading,
    isFetching,
    updateStatus,
    isUpdating,
    meta,
    page,
    setPage,
    isError,
    refetch,
  } = useCustomers({
    search: debouncedSearch || undefined,
    status: statusFilter === 'ALL' ? undefined : statusFilter,
    verificationStatus: verificationFilter === 'ALL' ? undefined : verificationFilter,
  });

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput, setPage]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Directory"
        description="Server-filtered customer accounts, KYC status, booking-only credits balance, and safety flags."
        action={
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        }
      />

      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <CardTitle>All Customers</CardTitle>
              <CardDescription>
                {isError
                  ? 'Directory failed to load from the server.'
                  : `Showing ${customers.length} customer(s)${meta ? ` · Total ${meta.totalItems} matching` : ''}.`}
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
                  aria-label="Search customers"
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
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex min-h-48 items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Loading customers...</span>
            </div>
          ) : isError ? (
            <div
              role="alert"
              className="flex min-h-48 flex-col items-center justify-center gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center"
            >
              <AlertTriangle className="h-6 w-6 text-destructive" />
              <div className="space-y-1">
                <p className="text-sm font-medium">Could not load customers.</p>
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
              <Table className="min-w-[950px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="min-w-[180px]">Customer</TableHead>
                    <TableHead className="min-w-[160px]">Contact</TableHead>
                    <TableHead className="min-w-[110px]">Joined</TableHead>
                    <TableHead className="min-w-[110px]">KYC</TableHead>
                    <TableHead className="min-w-[90px]">Bookings</TableHead>
                    <TableHead className="min-w-[100px]">Credits</TableHead>
                    <TableHead className="min-w-[120px]">Account / Flags</TableHead>
                    <TableHead className="min-w-[120px] text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customers.map((customer) => (
                    <TableRow key={customer.id}>
                      <TableCell>
                        <Link
                          href={`/customers/${customer.id}`}
                          className="font-medium hover:underline text-primary"
                        >
                          {customer.name}
                        </Link>
                        <div
                          className="text-xs text-muted-foreground truncate max-w-[180px] font-mono"
                          title={customer.id}
                        >
                          {customer.id}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">{customer.email || '—'}</div>
                        <div className="text-xs text-muted-foreground">{customer.phone}</div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {customer.joinDate && !Number.isNaN(Date.parse(customer.joinDate))
                          ? new Date(customer.joinDate).toLocaleDateString('en-IN')
                          : customer.joinDate || '—'}
                      </TableCell>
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
                                disabled={isUpdating}
                                onClick={() =>
                                  setPendingAction({ customer, nextStatus: 'SUSPENDED' })
                                }
                                title="Suspend User"
                              >
                                <Ban className="h-4 w-4 mr-1" /> Suspend
                              </Button>
                            ) : (
                              <Button
                                variant="default"
                                size="sm"
                                disabled={isUpdating}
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
              {customers.length === 0 && (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No customers match your current filters.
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
                ? 'Suspend Customer Account?'
                : 'Restore Customer Account?'}
            </DialogTitle>
            <DialogDescription>
              {pendingAction?.nextStatus === 'SUSPENDED'
                ? `${pendingAction?.customer.name} will be suspended locally and queued via the durable outbox to sign out the Customer app.`
                : `${pendingAction?.customer.name} will be restored locally and synced via the durable outbox to the Customer app.`}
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
