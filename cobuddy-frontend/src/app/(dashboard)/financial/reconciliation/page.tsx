'use client';

import { PageHeader } from '@/components/layout/PageHeader';
import { useReconciliation } from '@/modules/financial/reconciliation/hooks/useReconciliation';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, CheckCircle } from 'lucide-react';

export default function ReconciliationPage() {
  const { records, isLoading, updateStatus, isUpdating } = useReconciliation() as ReturnType<
    typeof useReconciliation
  > & { isUpdating?: boolean };

  if (isLoading) return <div className="">Loading...</div>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment Gateway Reconciliation"
        description="Monitor internal ledger records against Razorpay settlements, gateway fees/GST, and amount mismatches."
      />

      <Card>
        <CardHeader>
          <CardTitle>Reconciliation Ledger</CardTitle>
          <CardDescription>
            Compare internal ledger totals with Razorpay settlement amounts. Gateway fee/GST
            line-items appear once reported by Razorpay settlement data (never estimated).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {records.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              No reconciliation records yet. Records appear here once payment gateway settlements
              sync.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Gateway Transaction ID</TableHead>
                  <TableHead>Internal TXN</TableHead>
                  <TableHead>Internal Amount</TableHead>
                  <TableHead>Gateway Amount</TableHead>
                  <TableHead>Difference / Fee</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Mismatch Details</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((record) => {
                  const hasGatewayAmt =
                    typeof record.gatewayAmount === 'number' &&
                    Number.isFinite(record.gatewayAmount);
                  const diff = hasGatewayAmt ? record.amount - record.gatewayAmount! : null;
                  return (
                    <TableRow key={record.id}>
                      <TableCell className="font-medium text-xs font-mono">
                        {record.gatewayTxnId || record.id}
                      </TableCell>
                      <TableCell className="text-xs font-mono">
                        {record.internalTxnId || '-'}
                      </TableCell>
                      <TableCell>₹{record.amount.toLocaleString('en-IN')}</TableCell>
                      <TableCell>
                        {hasGatewayAmt
                          ? `₹${record.gatewayAmount!.toLocaleString('en-IN')}`
                          : 'Pending'}
                      </TableCell>
                      <TableCell className="text-xs">
                        {diff === null
                          ? '—'
                          : diff === 0
                            ? '₹0'
                            : `₹${diff.toLocaleString('en-IN')}`}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            record.matchStatus === 'MATCHED'
                              ? 'default'
                              : record.matchStatus === 'MISMATCHED'
                                ? 'destructive'
                                : 'outline'
                          }
                        >
                          {record.matchStatus}
                        </Badge>
                      </TableCell>
                      <TableCell
                        className="max-w-xs truncate text-xs text-muted-foreground"
                        title={record.mismatchNote}
                      >
                        {record.mismatchNote || '-'}
                      </TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          {record.matchStatus === 'MISMATCHED' && (
                            <>
                              <Button
                                variant="default"
                                size="sm"
                                disabled={Boolean(isUpdating)}
                                onClick={() => updateStatus({ id: record.id, status: 'MATCHED' })}
                                title="Force Reconcile"
                              >
                                <CheckCircle className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="destructive"
                                size="sm"
                                disabled={Boolean(isUpdating)}
                                onClick={() =>
                                  updateStatus({ id: record.id, status: 'MISMATCHED' })
                                }
                                title="Flag Issue"
                              >
                                <AlertTriangle className="h-4 w-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
