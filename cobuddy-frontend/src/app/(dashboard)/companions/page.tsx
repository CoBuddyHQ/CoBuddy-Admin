'use client';

import { PageHeader } from '@/components/layout/PageHeader';
import { useCompanions } from '@/modules/companions/hooks/useCompanions';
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
import { Ban, CheckCircle } from 'lucide-react';
import Link from 'next/link';

export default function CompanionsPage() {
  const { companions, isLoading, updateStatus } = useCompanions();

  if (isLoading) return <div className="">Loading...</div>;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Companion Directory"
        description="Manage companion profiles, onboarding status, and performance."
      />

      <Card>
        <CardHeader>
          <CardTitle>All Companions</CardTitle>
          <CardDescription>
            View performance, approve applications, or manage accounts.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table className="w-full">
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
                          className={`h-full ${companion.trustScore >= 80 ? 'bg-green-500' : companion.trustScore >= 50 ? 'bg-yellow-500' : 'bg-red-500'}`}
                          style={{ width: `${companion.trustScore}%` }}
                        />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{companion.totalSessions}</TableCell>
                  <TableCell>₹{companion.totalEarnings.toLocaleString()}</TableCell>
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
                    <div className="flex gap-2">
                      {companion.status === 'ACTIVE' ? (
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => updateStatus({ id: companion.id, status: 'SUSPENDED' })}
                          title="Suspend User"
                        >
                          <Ban className="h-4 w-4 mr-1" /> Suspend
                        </Button>
                      ) : (
                        <Button
                          variant="default"
                          size="sm"
                          onClick={() => updateStatus({ id: companion.id, status: 'ACTIVE' })}
                          title="Restore User"
                        >
                          <CheckCircle className="h-4 w-4 mr-1" /> Restore
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
