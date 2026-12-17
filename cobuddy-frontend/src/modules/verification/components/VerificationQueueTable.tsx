import { VerificationCase } from '../types';
import { STATUS_LABELS } from '../constants';
import { formatDate } from '@/lib/utils/formatDate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '@tremor/react';

interface Props {
  cases: VerificationCase[];
  selectedCaseId: string | null;
  onSelectCase: (id: string) => void;
}

function getCaseGuidance(c: VerificationCase): { reason: string; nextAction: string } {
  if (c.status === 'APPROVED' || c.status === 'AUTO_APPROVED') {
    return { reason: 'All required checks cleared', nextAction: 'No action needed' };
  }
  if (c.status === 'REJECTED' || c.status === 'AUTO_REJECTED') {
    return { reason: 'Case rejected', nextAction: 'Monitor resubmission if requested' };
  }
  if (c.documentValid === false) {
    return { reason: 'Document validation failed', nextAction: 'Request document resubmission' };
  }
  if (c.livenessPass === false) {
    return { reason: 'Liveness check failed', nextAction: 'Request live selfie retake' };
  }
  if (c.documentValid === null) {
    return { reason: 'ID check pending', nextAction: 'Verify ID document details' };
  }
  if (c.livenessPass === null) {
    return { reason: 'Liveness not verified automatically', nextAction: 'Inspect selfie evidence' };
  }
  if (c.faceMatchScore === null) {
    return { reason: 'Face match pending', nextAction: 'Compare selfie vs profile photo' };
  }
  if (c.faceMatchScore < 80) {
    return {
      reason: `Low face match (${c.faceMatchScore}%)`,
      nextAction: 'Manual identity review',
    };
  }
  return { reason: 'Ready for final sign-off', nextAction: 'Approve or reject case' };
}

export function VerificationQueueTable({ cases, selectedCaseId, onSelectCase }: Props) {
  return (
    <Table>
      <TableHead>
        <TableRow>
          <TableHeaderCell>ID</TableHeaderCell>
          <TableHeaderCell>Name</TableHeaderCell>
          <TableHeaderCell>Type</TableHeaderCell>
          <TableHeaderCell>Auto-Check</TableHeaderCell>
          <TableHeaderCell>Status</TableHeaderCell>
          <TableHeaderCell>Reason / Next Action</TableHeaderCell>
          <TableHeaderCell>Submitted</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {cases.map((c) => (
          <TableRow
            key={c.id}
            className={`cursor-pointer hover:bg-muted/50 transition-colors ${selectedCaseId === c.id ? 'bg-muted' : ''}`}
            onClick={() => onSelectCase(c.id)}
          >
            <TableCell className="font-medium">
              <Button
                variant="link"
                onClick={(event) => {
                  event.stopPropagation();
                  onSelectCase(c.id);
                }}
                aria-label={`Review ${c.caseRef ?? c.id}`}
              >
                {c.caseRef ?? c.id}
              </Button>
            </TableCell>
            <TableCell>{c.applicantName}</TableCell>
            <TableCell>{c.applicantType}</TableCell>
            <TableCell>
              <div className="flex flex-col gap-1 text-xs">
                <span>
                  Face: {c.faceMatchScore === null ? 'Not checked' : c.faceMatchScore + '%'}
                </span>
                <span
                  className={
                    c.livenessPass === null
                      ? 'text-muted-foreground'
                      : c.livenessPass
                        ? 'text-green-600'
                        : 'text-red-600'
                  }
                >
                  Liveness:{' '}
                  {c.livenessPass === null ? 'Not checked' : c.livenessPass ? 'Pass' : 'Fail'}
                </span>
                <span
                  className={
                    c.documentValid === null
                      ? 'text-muted-foreground'
                      : c.documentValid
                        ? 'text-green-600'
                        : 'text-red-600'
                  }
                >
                  Doc:{' '}
                  {c.documentValid === null ? 'Not checked' : c.documentValid ? 'Valid' : 'Invalid'}
                </span>
              </div>
            </TableCell>
            <TableCell>
              <Badge
                variant={
                  c.status === 'APPROVED' || c.status === 'AUTO_APPROVED'
                    ? 'default'
                    : c.status === 'REJECTED' || c.status === 'AUTO_REJECTED'
                      ? 'destructive'
                      : 'secondary'
                }
              >
                {STATUS_LABELS[c.status]}
              </Badge>
            </TableCell>
            <TableCell>
              {(() => {
                const guidance = getCaseGuidance(c);
                return (
                  <div className="flex flex-col gap-0.5 text-xs max-w-[220px]">
                    <span className="font-medium text-foreground">{guidance.reason}</span>
                    <span className="text-muted-foreground">{guidance.nextAction}</span>
                  </div>
                );
              })()}
            </TableCell>
            <TableCell className="text-muted-foreground">{formatDate(c.submittedAt)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
