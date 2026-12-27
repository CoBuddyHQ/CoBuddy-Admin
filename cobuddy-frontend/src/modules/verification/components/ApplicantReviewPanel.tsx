'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  History,
  ImageIcon,
  Landmark,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import axios from '@/lib/api/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { GoogleMapCanvas } from '@/components/maps/GoogleMapCanvas';
import { isValidAdminCoord } from '@/components/maps/mapConfig';

export interface ReviewEvidenceBundle {
  applicantType: 'CUSTOMER' | 'COMPANION';
  applicantId: string;
  sourceStatus: 'live' | 'partial' | 'unavailable';
  sourceError: string | null;
  fetchedAt: string;
  tokenExpiresAt: string;
  evidence: {
    identity?: {
      id: string;
      name?: string | null;
      maskedPhone?: string | null;
      maskedEmail?: string | null;
      city?: string | null;
      dob?: string | null;
      age?: number | null;
      is18Plus?: boolean | null;
      gender?: string | null;
      accountStatus?: string | null;
      profileStatus?: string | null;
      verificationStatus?: string | null;
      onboardingStep?: string | null;
      isOnboardingComplete?: boolean;
      createdAt?: string | null;
      updatedAt?: string | null;
      submittedAt?: string | null;
    };
    profile?: {
      photoUrl?: string | null;
      galleryPhotos?: Array<{
        id: string;
        url: string;
        sortOrder?: number;
        moderationStatus?: string;
      }>;
      bio?: string | null;
      tagline?: string | null;
      categories?: string[];
      interests?: string[];
      languages?: Array<{ language: string; proficiency?: string | null }>;
      spokenLanguages?: string[];
      serviceAreas?: Array<{ id?: string; area: string; city?: string }>;
      hourlyRate?: number | null;
      sessionDuration?: number | null;
      travelRadius?: number | null;
      isOnline?: boolean;
      isAvailable?: boolean;
      lastActiveAt?: string | null;
      vacationMode?: {
        enabled?: boolean;
        awayFrom?: string | null;
        returnOn?: string | null;
      } | null;
    };
    kyc?: {
      status?: string | null;
      docType?: string | null;
      maskedDocNumber?: string | null;
      legalName?: string | null;
      provider?: string | null;
      environment?: string | null;
      isSandbox?: boolean;
      verificationId?: string | null;
      referenceId?: string | null;
      documentFetched?: boolean;
      photoFetched?: boolean;
      submittedAt?: string | null;
      verifiedAt?: string | null;
      rejectedAt?: string | null;
      rejectionReason?: string | null;
      maskedPan?: string | null;
      panName?: string | null;
      hasGst?: boolean;
      hasFrontDoc?: boolean;
      hasBackDoc?: boolean;
      hasSelfie?: boolean;
      hasLiveness?: boolean;
      hasAddressDoc?: boolean;
      hasPoliceDoc?: boolean;
    };
    bank?: {
      bankVerified?: boolean;
      maskedBankAccount?: string | null;
      bankIfsc?: string | null;
      bankName?: string | null;
      accountHolderName?: string | null;
      bankVerificationStatus?: string | null;
      bankNameMatchResult?: string | null;
      bankIsSandbox?: boolean;
      maskedUpi?: string | null;
      upiVerificationStatus?: string | null;
      payoutEligibility?: string | null;
    };
    location?: {
      declaredCity?: string | null;
      locationAddress?: string | null;
      locationPermissionGranted?: boolean;
      serviceAreas?: Array<{ area: string; city?: string }>;
      source?: string | null;
      label?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      updatedAt?: string | null;
      isStale?: boolean;
      isOnline?: boolean;
      lastActiveAt?: string | null;
    };
    profileChangeRequests?: Array<{
      id: string;
      status: string;
      reason?: string | null;
      reviewNotes?: string | null;
      reviewedByName?: string | null;
      createdAt: string;
      decidedAt?: string | null;
    }>;
  } | null;
  signedMedia: Record<string, string | null>;
  verificationCases?: Array<{
    id: string;
    caseRef: string;
    status: string;
    provider?: string | null;
    submittedAt: string;
    decidedAt?: string | null;
  }>;
  outboxEntries?: Array<{
    id: string;
    eventType: string;
    status: string;
    attempts: number;
    lastHttpStatus?: number | null;
    lastError?: string | null;
    createdAt: string;
    syncedAt?: string | null;
  }>;
  auditLogs?: Array<{
    id: string;
    adminName: string;
    action: string;
    moduleAffected: string;
    timestamp: string;
  }>;
}

function buildAbsoluteProxyUrl(relPath: string | null | undefined): string | null {
  if (!relPath) return null;
  const apiBase = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/+$/, '');
  if (/^https?:\/\//i.test(relPath)) return relPath;
  if (apiBase.endsWith('/api') && relPath.startsWith('/api/')) {
    return `${apiBase.slice(0, -4)}${relPath}`;
  }
  return apiBase ? `${apiBase}${relPath}` : relPath;
}

export function ApplicantReviewPanel({
  applicantType,
  applicantId,
}: {
  applicantType: 'CUSTOMER' | 'COMPANION';
  applicantId: string;
}) {
  const [revealedSlots, setRevealedSlots] = useState<Record<string, boolean>>({});
  const [failedSlots, setFailedSlots] = useState<Record<string, boolean>>({});
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['verification', 'evidence-bundle', applicantType, applicantId],
    queryFn: async () => {
      const res = await axios.get<{ data: ReviewEvidenceBundle }>(
        `/verification/cases/applicants/${applicantType}/${encodeURIComponent(applicantId)}/evidence-bundle`,
      );
      return res.data.data;
    },
    staleTime: 0,
    refetchOnWindowFocus: true,
  });

  const refreshEvidence = async () => {
    setFailedSlots({});
    await query.refetch();
  };

  if (query.isPending) {
    return (
      <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading live review evidence...
      </div>
    );
  }

  if (query.isError) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 space-y-2 text-sm"
      >
        <p className="font-medium text-destructive">
          Unable to load live review evidence (requires Moderator / Super Admin access).
        </p>
        <Button size="sm" variant="outline" onClick={() => void refreshEvidence()}>
          Retry
        </Button>
      </div>
    );
  }

  const bundle = query.data;
  const ev = bundle?.evidence;
  const identity = ev?.identity;
  const profile = ev?.profile;
  const kyc = ev?.kyc;
  const bank = ev?.bank;
  const location = ev?.location;

  const mediaItems: Array<{ slot: string; label: string; present: boolean }> =
    applicantType === 'COMPANION'
      ? [
          { slot: 'front', label: 'ID Front', present: Boolean(kyc?.hasFrontDoc) },
          { slot: 'back', label: 'ID Back', present: Boolean(kyc?.hasBackDoc) },
          { slot: 'selfie', label: 'Live Selfie', present: Boolean(kyc?.hasSelfie) },
          { slot: 'address', label: 'Address Proof', present: Boolean(kyc?.hasAddressDoc) },
          { slot: 'police', label: 'Police Verification', present: Boolean(kyc?.hasPoliceDoc) },
        ]
      : [
          { slot: 'front', label: 'ID Front', present: Boolean(kyc?.hasFrontDoc) },
          { slot: 'back', label: 'ID Back', present: Boolean(kyc?.hasBackDoc) },
          { slot: 'selfie', label: 'Live Selfie', present: Boolean(kyc?.hasSelfie) },
        ];

  return (
    <div className="space-y-4">
      {/* Live Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={bundle.sourceStatus === 'live' ? 'default' : 'destructive'}>
            {bundle.sourceStatus === 'live' ? 'Live Upstream Evidence' : 'Upstream Unavailable'}
          </Badge>
          {kyc?.isSandbox ? (
            <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40">
              SANDBOX / TEST ONLY
            </Badge>
          ) : null}
          {identity?.is18Plus === true ? (
            <Badge
              variant="outline"
              className="border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
            >
              18+ Verified ({identity.age}y)
            </Badge>
          ) : identity?.is18Plus === false ? (
            <Badge variant="destructive">Under 18 Flag</Badge>
          ) : (
            <Badge variant="outline">DOB Unavailable</Badge>
          )}
          <span className="text-muted-foreground">
            Last updated{' '}
            {bundle.fetchedAt && Number.isFinite(Date.parse(bundle.fetchedAt))
              ? new Date(bundle.fetchedAt).toLocaleTimeString('en-IN')
              : 'Unavailable'}
          </span>
        </div>
        <Button
          size="sm"
          variant="outline"
          disabled={query.isFetching}
          onClick={() => void refreshEvidence()}
        >
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${query.isFetching ? 'animate-spin' : ''}`} />
          Refresh Evidence &amp; Links
        </Button>
      </div>

      {bundle.sourceError ? (
        <div
          role="alert"
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{bundle.sourceError} Showing locally stored Admin records below.</span>
        </div>
      ) : null}

      {/* KYC & Liveness Section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-primary" />
            KYC &amp; Liveness Evidence
          </CardTitle>
          <CardDescription>
            Private media is hidden by default and served via 5-minute signed proxy links with audit
            logging.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Status</div>
              <div className="font-medium capitalize">{kyc?.status || 'Not available'}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Provider</div>
              <div className="font-medium">
                {kyc?.provider || '—'}
                {kyc?.environment ? ` (${kyc.environment})` : ''}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Masked ID</div>
              <div className="font-mono text-xs mt-0.5">
                {kyc?.docType || 'ID'} · {kyc?.maskedDocNumber || 'None stored'}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Reference ID</div>
              <div className="font-mono text-xs break-all mt-0.5">
                {kyc?.referenceId || kyc?.verificationId || '—'}
              </div>
            </div>
          </div>

          {kyc?.rejectionReason ? (
            <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs">
              <strong>Last Rejection / Resubmission Note:</strong> {kyc.rejectionReason}
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {mediaItems.map(({ slot, label, present }) => {
              const signedUrl = buildAbsoluteProxyUrl(bundle.signedMedia?.[slot]);
              const isRevealed = Boolean(revealedSlots[slot]);
              const isFailed = Boolean(failedSlots[slot]);
              return (
                <div key={slot} className="rounded-md border bg-muted/20 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium">{label}</span>
                    {present && signedUrl ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => {
                          setFailedSlots((p) => ({ ...p, [slot]: false }));
                          setRevealedSlots((p) => ({ ...p, [slot]: !p[slot] }));
                        }}
                      >
                        {isRevealed ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5 mr-1" /> Hide
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5 mr-1" /> Reveal
                          </>
                        )}
                      </Button>
                    ) : null}
                  </div>
                  <div className="aspect-[4/3] rounded border bg-muted flex items-center justify-center overflow-hidden">
                    {!present ? (
                      <span className="text-xs text-muted-foreground text-center px-2">
                        {slot === 'front' && kyc?.documentFetched
                          ? 'Provider-verified (no raw image retained).'
                          : 'Not submitted.'}
                      </span>
                    ) : !isRevealed ? (
                      <span className="text-xs text-muted-foreground text-center px-2">
                        Hidden for privacy. Click Reveal (audit logged).
                      </span>
                    ) : isFailed || !signedUrl ? (
                      <div className="text-center space-y-1 p-2">
                        <p className="text-xs text-destructive">Link expired or unavailable.</p>
                        <Button size="sm" variant="outline" onClick={() => void refreshEvidence()}>
                          Refresh Link
                        </Button>
                      </div>
                    ) : (
                      <img
                        src={signedUrl}
                        alt={label}
                        referrerPolicy="no-referrer"
                        onClick={() => setLightboxUrl(signedUrl)}
                        onError={() => setFailedSlots((p) => ({ ...p, [slot]: true }))}
                        className="h-full w-full object-contain cursor-zoom-in"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Note: Liveness anti-spoofing scores and face-match confidence require persisted provider
            webhooks and are shown only when actually stored — never fabricated.
          </p>
        </CardContent>
      </Card>

      {/* Profile & Photos */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ImageIcon className="h-4 w-4 text-primary" />
            Profile &amp; Photos
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Masked Contact</div>
              <div className="font-mono text-xs mt-0.5">
                {identity?.maskedPhone || '—'}
                {identity?.maskedEmail ? ` · ${identity.maskedEmail}` : ''}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Bio</div>
              <div className="text-xs mt-0.5">{profile?.bio || 'No bio saved.'}</div>
            </div>
            {applicantType === 'COMPANION' ? (
              <div>
                <div className="text-xs text-muted-foreground">Rate / Radius</div>
                <div className="text-xs font-medium mt-0.5">
                  {profile?.hourlyRate ? `₹${profile.hourlyRate}/hr` : 'Rate unset'} ·{' '}
                  {profile?.travelRadius ? `${profile.travelRadius} km` : 'Radius unset'}
                </div>
              </div>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            {(profile?.categories || profile?.interests || []).map((tag) => (
              <Badge key={tag} variant="outline">
                {tag.replace(/_/g, ' ')}
              </Badge>
            ))}
          </div>
          {profile?.photoUrl || (profile?.galleryPhotos && profile.galleryPhotos.length > 0) ? (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {profile.photoUrl ? (
                <button
                  type="button"
                  onClick={() => setLightboxUrl(profile.photoUrl!)}
                  className="aspect-square overflow-hidden rounded border bg-muted"
                >
                  <img
                    src={profile.photoUrl}
                    alt="Profile"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                </button>
              ) : null}
              {(profile.galleryPhotos || []).map((gp) => (
                <button
                  key={gp.id}
                  type="button"
                  onClick={() => setLightboxUrl(gp.url)}
                  className="relative aspect-square overflow-hidden rounded border bg-muted"
                >
                  <img
                    src={gp.url}
                    alt="Gallery"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  {gp.moderationStatus ? (
                    <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
                      {gp.moderationStatus}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">No profile or gallery photos uploaded.</p>
          )}
        </CardContent>
      </Card>

      {/* Location & Service Areas */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2 text-base">
            <span className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary" />
              Location &amp; Service Areas
            </span>
            <Link href="/operations/live-map">
              <Button size="sm" variant="outline">
                Open Live Map
              </Button>
            </Link>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="text-xs text-muted-foreground">Declared City</div>
              <div className="font-medium">{location?.declaredCity || '—'}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Source</div>
              <div className="font-medium capitalize">
                {String(location?.source || 'unavailable').replace(/_/g, ' ')}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Approximate Area</div>
              <div className="font-mono text-xs mt-0.5">
                {isValidAdminCoord(location?.latitude, location?.longitude)
                  ? `${location!.latitude}, ${location!.longitude} (~rounded)`
                  : 'No GPS coordinates'}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Freshness</div>
              <div className="text-xs mt-0.5">
                {location?.updatedAt && Number.isFinite(Date.parse(location.updatedAt))
                  ? new Date(location.updatedAt).toLocaleString('en-IN')
                  : 'Unavailable'}
                {location?.isStale ? ' · Stale (>30m)' : ''}
              </div>
            </div>
          </div>
          {isValidAdminCoord(location?.latitude, location?.longitude) && (
            <div className="h-[220px] overflow-hidden rounded-md border bg-muted">
              <GoogleMapCanvas
                title="Declared approximate service area"
                pins={[
                  {
                    id: `${applicantType}-${applicantId}-area`,
                    label: location?.declaredCity || 'Approximate area',
                    sublabel: 'Rounded approximate area (exact home coordinates never shown)',
                    lat: Number(location!.latitude),
                    lng: Number(location!.longitude),
                    source: String(location?.source || 'declared_area').replace(/_/g, ' '),
                    updatedAt: location?.updatedAt ?? null,
                    isStale: Boolean(location?.isStale),
                    isApproximate: true,
                    tone: location?.isStale ? 'warning' : 'info',
                  },
                ]}
                emptyMessage="Approximate coordinates unavailable."
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Bank / Payouts (Companion only) */}
      {applicantType === 'COMPANION' ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Landmark className="h-4 w-4 text-primary" />
              Bank &amp; Payout Verification (Masked)
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
            <div>
              <div className="text-xs text-muted-foreground">Bank Account</div>
              <div className="font-mono text-xs mt-0.5">
                {bank?.maskedBankAccount || 'Not submitted'}
              </div>
              <div className="text-[11px] text-muted-foreground">{bank?.bankIfsc || ''}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Name Match</div>
              <div className="text-xs font-medium mt-0.5">
                {bank?.bankNameMatchResult || bank?.bankVerificationStatus || 'Not checked'}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">UPI Status</div>
              <div className="text-xs font-medium mt-0.5">
                {bank?.maskedUpi || 'None'} · {bank?.upiVerificationStatus || 'NOT_VERIFIED'}
              </div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Payout Eligibility</div>
              <Badge variant={bank?.bankVerified && !bank?.bankIsSandbox ? 'outline' : 'secondary'}>
                {bank?.payoutEligibility || 'BLOCKED_UNVERIFIED'}
              </Badge>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* History & Sync Audit Log */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-primary" />
            History, Outbox Sync &amp; Audit Log
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {bundle.outboxEntries && bundle.outboxEntries.length > 0 ? (
            <div className="space-y-1">
              <div className="font-medium text-muted-foreground uppercase">
                Downstream Sync Outbox
              </div>
              {bundle.outboxEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-1.5"
                >
                  <span className="font-medium">{entry.eventType}</span>
                  <span className="flex items-center gap-2">
                    <Badge variant={entry.status === 'SYNCED' ? 'default' : 'secondary'}>
                      {entry.status === 'SYNCED' ? <CheckCircle2 className="h-3 w-3 mr-1" /> : null}
                      {entry.status}
                    </Badge>
                    <span className="text-muted-foreground">
                      {entry.createdAt && Number.isFinite(Date.parse(entry.createdAt))
                        ? new Date(entry.createdAt).toLocaleString('en-IN')
                        : 'Unavailable'}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          ) : null}
          {bundle.auditLogs && bundle.auditLogs.length > 0 ? (
            <div className="space-y-1">
              <div className="font-medium text-muted-foreground uppercase">
                Admin Access &amp; Decisions
              </div>
              {bundle.auditLogs.slice(0, 10).map((log) => (
                <div key={log.id} className="text-muted-foreground">
                  <span className="font-medium text-foreground">{log.action}</span> ·{' '}
                  {log.adminName} ·{' '}
                  {log.timestamp && Number.isFinite(Date.parse(log.timestamp))
                    ? new Date(log.timestamp).toLocaleString('en-IN')
                    : 'Unavailable'}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground">No audit entries recorded yet.</p>
          )}
        </CardContent>
      </Card>

      {/* Simple Lightbox Modal */}
      {lightboxUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            aria-label="Close zoom preview"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 rounded-full bg-white/10 p-2 text-white hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Zoomed evidence preview"
            referrerPolicy="no-referrer"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[90vw] rounded-lg object-contain bg-black"
          />
        </div>
      ) : null}
    </div>
  );
}
