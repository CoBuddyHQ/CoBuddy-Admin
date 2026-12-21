'use client';

import { useState } from 'react';

interface Props {
  idUrl: string;
  selfieUrl: string;
  faceScore: number | null;
  liveness: boolean | null;
  docValid: boolean | null;
}

function isRenderableEvidenceUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.toLowerCase() === 'pending') return false;
  return /^(https?:\/\/|\/)/i.test(trimmed);
}

export function EvidenceViewer({ idUrl, selfieUrl, faceScore, liveness, docValid }: Props) {
  const [selfieRevealed, setSelfieRevealed] = useState(false);
  const [idFailed, setIdFailed] = useState(false);
  const [selfieFailed, setSelfieFailed] = useState(false);
  const hasIdImage = isRenderableEvidenceUrl(idUrl) && !idFailed;
  const hasSelfieImage = isRenderableEvidenceUrl(selfieUrl);

  return (
    <div className="space-y-4">
      <h4 className="font-medium text-sm text-muted-foreground uppercase tracking-wider">
        Evidence
      </h4>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <p className="text-sm font-medium">ID Verification</p>
          <div className="aspect-[4/3] bg-muted rounded-md overflow-hidden border relative flex items-center justify-center">
            {hasIdImage ? (
              <img
                onError={() => setIdFailed(true)}
                referrerPolicy="no-referrer"
                src={idUrl}
                alt="ID Document"
                className="object-contain w-full h-full"
              />
            ) : (
              <p className="text-xs text-muted-foreground text-center px-3">
                No document image available. Confirm provider evidence separately.
              </p>
            )}
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Private Live Selfie</p>
            {hasSelfieImage && (
              <button
                type="button"
                onClick={() => setSelfieRevealed((prev) => !prev)}
                className="text-xs font-medium text-primary underline"
              >
                {selfieRevealed ? 'Hide' : 'Reveal'}
              </button>
            )}
          </div>
          <div className="aspect-[3/4] bg-muted rounded-md overflow-hidden border relative flex items-center justify-center">
            {selfieFailed ? (
              <p role="alert">Unable to load selfie.</p>
            ) : selfieRevealed && hasSelfieImage ? (
              <img
                referrerPolicy="no-referrer"
                onError={() => setSelfieFailed(true)}
                src={selfieUrl}
                alt="Private Live Selfie"
                className="object-contain w-full h-full"
              />
            ) : (
              <p className="text-xs text-muted-foreground text-center px-3">
                {hasSelfieImage
                  ? 'Hidden by default for privacy. Click Reveal for authorized review.'
                  : 'No live selfie submitted yet.'}
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="bg-muted/30 p-3 rounded-md border space-y-2 text-sm">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Face Match Score:</span>
          <span
            className={`font-medium ${faceScore === null ? 'text-muted-foreground' : faceScore >= 90 ? 'text-green-600' : faceScore < 30 ? 'text-red-600' : 'text-orange-500'}`}
          >
            {faceScore === null ? 'Not checked' : faceScore + '%'}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Liveness Check:</span>
          <span
            className={`font-medium ${liveness === null ? 'text-muted-foreground' : liveness ? 'text-green-600' : 'text-red-600'}`}
          >
            {liveness === null ? 'Not checked' : liveness ? 'Passed' : 'Failed'}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Document Validity:</span>
          <span
            className={`font-medium ${docValid === null ? 'text-muted-foreground' : docValid ? 'text-green-600' : 'text-red-600'}`}
          >
            {docValid === null ? 'Not checked' : docValid ? 'Valid' : 'Invalid'}
          </span>
        </div>
      </div>
    </div>
  );
}
