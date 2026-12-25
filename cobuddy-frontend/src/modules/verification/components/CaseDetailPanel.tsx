import { VerificationCase } from '../types';
import { Button } from '@/components/ui/button';
import { ChevronLeft } from 'lucide-react';
import { ApplicantReviewPanel } from './ApplicantReviewPanel';
import { DecisionActions } from './DecisionActions';
import { formatDate } from '@/lib/utils/formatDate';
import { Badge } from '@/components/ui/badge';
import { STATUS_LABELS } from '../constants';

interface Props {
  caseData: VerificationCase;
  onClose: () => void;
}

export function CaseDetailPanel({ caseData, onClose }: Props) {
  return (
    <div className="flex flex-col h-full bg-background">
      <div className="flex flex-wrap items-center gap-2 p-4 border-b shrink-0 sticky top-0 bg-background z-10">
        <Button
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Back to verification queue"
          title="Back to verification queue"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <h2 className="font-semibold text-base min-w-0 flex-1 break-all">
          {caseData.caseRef ?? caseData.id}
        </h2>
        <Badge variant="outline" className="ml-auto">
          {STATUS_LABELS[caseData.status]}
        </Badge>
      </div>

      <div className="flex-1 overflow-auto p-4 space-y-6">
        <div>
          <h3 className="font-semibold mb-2 break-words">{caseData.applicantName}</h3>
          <div className="text-sm text-muted-foreground space-y-1">
            <p>Type: {caseData.applicantType}</p>
            <p>Doc Type: {caseData.documentType}</p>
            <p>Submitted: {formatDate(caseData.submittedAt)}</p>
            {caseData.applicantType === 'COMPANION' && caseData.backgroundDeclarationUrl && (
              <p className="mt-2">
                <a
                  href={caseData.backgroundDeclarationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 hover:underline"
                >
                  View Background Declaration
                </a>
              </p>
            )}
          </div>
        </div>

        {/* Persisted Verification Check Flags (honest "Not checked" when null) */}
        <div className="bg-muted/30 p-3 rounded-md border space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Face Match Score:</span>
            <span
              className={`font-medium ${caseData.faceMatchScore === null ? 'text-muted-foreground' : caseData.faceMatchScore >= 90 ? 'text-green-600' : caseData.faceMatchScore < 30 ? 'text-red-600' : 'text-orange-500'}`}
            >
              {caseData.faceMatchScore === null ? 'Not checked' : `${caseData.faceMatchScore}%`}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Liveness Check:</span>
            <span
              className={`font-medium ${caseData.livenessPass === null ? 'text-muted-foreground' : caseData.livenessPass ? 'text-green-600' : 'text-red-600'}`}
            >
              {caseData.livenessPass === null
                ? 'Not checked'
                : caseData.livenessPass
                  ? 'Passed'
                  : 'Failed'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Document Validity:</span>
            <span
              className={`font-medium ${caseData.documentValid === null ? 'text-muted-foreground' : caseData.documentValid ? 'text-green-600' : 'text-red-600'}`}
            >
              {caseData.documentValid === null
                ? 'Not checked'
                : caseData.documentValid
                  ? 'Valid'
                  : 'Invalid'}
            </span>
          </div>
        </div>

        {/* Live RBAC-protected Review Evidence Bundle (signed 5-min proxy links + audit log) */}
        {caseData.applicantId ? (
          <ApplicantReviewPanel
            key={`${caseData.applicantType}:${caseData.applicantId}:${caseData.submittedAt}`}
            applicantType={caseData.applicantType}
            applicantId={caseData.applicantId}
          />
        ) : (
          <p className="text-xs text-muted-foreground">
            Applicant reference missing on this verification case.
          </p>
        )}

        {/* Actions (only if pending) */}
        {caseData.status === 'PENDING_MANUAL_REVIEW' && (
          <DecisionActions key={caseData.id} caseId={caseData.id} />
        )}

        {/* Audit Trail */}
        <div className="space-y-3">
          <h4 className="font-medium text-sm text-muted-foreground uppercase tracking-wider">
            Audit Trail
          </h4>
          <div className="space-y-2">
            {caseData.auditTrail.map((log, i) => (
              <div key={i} className="text-sm bg-muted/20 p-3 rounded-md border">
                <div className="flex justify-between text-muted-foreground mb-1 text-xs">
                  <span>{log.actor}</span>
                  <span>{formatDate(log.timestamp)}</span>
                </div>
                <div className="font-medium">{log.action}</div>
                {log.notes && <div className="text-muted-foreground mt-1">{log.notes}</div>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
