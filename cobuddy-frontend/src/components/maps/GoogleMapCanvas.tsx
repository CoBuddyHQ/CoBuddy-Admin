'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin, RefreshCw, ShieldAlert } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import {
  type AdminMapCircle,
  type AdminMapPin,
  type AdminMapPolyline,
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsSearchUrl,
  getAdminGoogleMapsConfig,
  isValidAdminCoord,
} from './mapConfig';

const TONE_HEX: Record<NonNullable<AdminMapPin['tone']>, string> = {
  danger: '#dc2626',
  warning: '#d97706',
  success: '#15803d',
  info: '#0284c7',
  neutral: '#475569',
};

const TONE_BADGE_CLASSES: Record<NonNullable<AdminMapPin['tone']>, string> = {
  danger: 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300',
  warning: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300',
  success: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300',
  info: 'border-sky-500/40 bg-sky-500/10 text-sky-800 dark:text-sky-300',
  neutral: 'border-slate-500/40 bg-slate-500/10 text-slate-700 dark:text-slate-300',
};

const EMPTY_CIRCLES: AdminMapCircle[] = [];
const EMPTY_POLYLINES: AdminMapPolyline[] = [];
const authFailureListeners = new Set<() => void>();
let originalGmAuthFailure: (() => void) | undefined;
let gmAuthFailureInstalled = false;

function subscribeGmAuthFailure(listener: () => void) {
  const host = window as Window & { gm_authFailure?: () => void };
  if (!gmAuthFailureInstalled) {
    originalGmAuthFailure = host.gm_authFailure;
    host.gm_authFailure = () => {
      authFailureListeners.forEach((cb) => cb());
      originalGmAuthFailure?.();
    };
    gmAuthFailureInstalled = true;
  }
  authFailureListeners.add(listener);
  return () => {
    authFailureListeners.delete(listener);
    if (authFailureListeners.size === 0 && gmAuthFailureInstalled) {
      host.gm_authFailure = originalGmAuthFailure;
      originalGmAuthFailure = undefined;
      gmAuthFailureInstalled = false;
    }
  };
}

export function useGoogleMapAvailability(active: boolean) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active || ready || failed) return;
    const timer = window.setTimeout(() => setFailed(true), 12_000);
    return () => window.clearTimeout(timer);
  }, [active, ready, failed, attempt]);

  useEffect(() => {
    if (!active) return;
    return subscribeGmAuthFailure(() => setFailed(true));
  }, [active]);

  const retry = useCallback(() => {
    setFailed(false);
    setReady(false);
    setAttempt((n) => n + 1);
  }, []);

  return { ready, setReady, failed, setFailed, retry };
}

function MapCameraController({
  pins,
  selectedId,
  fitTrigger,
}: {
  pins: AdminMapPin[];
  selectedId: string | null;
  fitTrigger: number;
}) {
  const map = useMap();
  const lastFit = useRef<number | null>(null);
  const hadPinsRef = useRef(false);
  const lastSingleKeyRef = useRef<string | null>(null);
  const selected = pins.find((p) => p.id === selectedId);
  const sLat = selected?.lat;
  const sLng = selected?.lng;
  const singlePinKey =
    pins.length === 1 ? `${pins[0].id}:${pins[0].lat.toFixed(6)},${pins[0].lng.toFixed(6)}` : null;

  useEffect(() => {
    if (!map) return;
    if (!pins.length) {
      hadPinsRef.current = false;
      lastSingleKeyRef.current = null;
      return;
    }
    const gainedPins = !hadPinsRef.current;
    hadPinsRef.current = true;
    // Prioritize explicit selection over fitBounds in the same render cycle.
    if (sLat !== undefined && sLng !== undefined) {
      lastFit.current = fitTrigger;
      map.panTo({ lat: sLat, lng: sLng });
      map.setZoom(Math.max(map.getZoom() ?? 15, 15));
      return;
    }
    const singleMoved = pins.length === 1 && lastSingleKeyRef.current !== singlePinKey;
    if (lastFit.current === fitTrigger && !gainedPins && !singleMoved) return;
    lastFit.current = fitTrigger;
    if (pins.length === 1) {
      lastSingleKeyRef.current = singlePinKey;
      map.moveCamera({ center: { lat: pins[0].lat, lng: pins[0].lng }, zoom: 14 });
    } else {
      lastSingleKeyRef.current = null;
      const bounds = new google.maps.LatLngBounds();
      pins.forEach((p) => bounds.extend({ lat: p.lat, lng: p.lng }));
      map.fitBounds(bounds, 56);
    }
  }, [map, pins, fitTrigger, sLat, sLng, singlePinKey]);

  return null;
}

function MapOverlays({
  circles,
  polylines,
}: {
  circles: AdminMapCircle[];
  polylines: AdminMapPolyline[];
}) {
  const map = useMap();

  useEffect(() => {
    if (!map) return;
    const createdCircles = circles.map(
      (c) =>
        new google.maps.Circle({
          map,
          center: c.center,
          radius: Math.min(Math.max(c.radiusMeters, 1), 25_000),
          strokeColor: c.strokeColor,
          strokeOpacity: 0.75,
          strokeWeight: 1.5,
          fillColor: c.fillColor,
          fillOpacity: c.fillOpacity ?? 0.14,
        }),
    );
    const createdLines = polylines.map(
      (l) =>
        new google.maps.Polyline({
          map,
          path: l.path,
          strokeColor: l.strokeColor,
          strokeOpacity: 0.9,
          strokeWeight: l.strokeWeight ?? 3,
          geodesic: l.geodesic ?? true,
        }),
    );
    return () => {
      createdCircles.forEach((c) => c.setMap(null));
      createdLines.forEach((l) => l.setMap(null));
    };
  }, [map, circles, polylines]);

  return null;
}

export interface GoogleMapCanvasProps {
  title: string;
  pins: AdminMapPin[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  fitTrigger?: number;
  circles?: AdminMapCircle[];
  polylines?: AdminMapPolyline[];
  emptyMessage?: string;
  addressSummary?: string | null;
  onMapClick?: (lat: number, lng: number) => void;
  className?: string;
}

/**
 * Single reusable Google Maps JavaScript canvas for CoBuddy Admin.
 * Uses zero OpenStreetMap/third-party iframes and never invents fake coordinates.
 * When key/billing is disabled or unavailable, displays an honest address-only / coordinate list
 * with provenance, accuracy, timestamps, and external Google Maps handoff links.
 */
export function GoogleMapCanvas({
  title,
  pins,
  selectedId = null,
  onSelect,
  fitTrigger = 0,
  circles = EMPTY_CIRCLES,
  polylines = EMPTY_POLYLINES,
  emptyMessage = 'No valid coordinates available for this view.',
  addressSummary,
  onMapClick,
  className = 'h-full w-full',
}: GoogleMapCanvasProps) {
  const { apiKey, mapId, enabled, killSwitchOff } = getAdminGoogleMapsConfig();
  const { ready, setReady, failed, setFailed, retry } = useGoogleMapAvailability(enabled);
  const handleError = useCallback(() => setFailed(true), [setFailed]);

  const validPins = useMemo(() => pins.filter((p) => isValidAdminCoord(p.lat, p.lng)), [pins]);
  const focusPin = validPins.find((p) => p.id === selectedId) ?? validPins[0] ?? null;

  // Honest non-fake Google Maps unavailable / address-only panel (zero OSM iframe).
  if (!enabled || failed) {
    const reasonText = killSwitchOff
      ? 'Google Maps JS API disabled by configuration (NEXT_PUBLIC_GOOGLE_MAPS_ENABLED=false).'
      : !apiKey
        ? 'Google Maps JavaScript API key not configured — showing address-only coordinate panel.'
        : 'Google Maps failed to load or quota/billing restriction prevented rendering.';

    return (
      <div
        role="region"
        aria-label={`${title} (address-only view)`}
        className={`flex flex-col justify-between bg-muted/40 ${className}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-amber-50/90 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            <span>{reasonText}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {enabled && failed && (
              <button
                type="button"
                onClick={retry}
                className={buttonVariants({ variant: 'outline', size: 'sm' })}
              >
                <RefreshCw className="h-3 w-3" /> Retry Map
              </button>
            )}
            {focusPin && (
              <>
                <a
                  href={buildGoogleMapsDirectionsUrl(focusPin.lat, focusPin.lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  <ExternalLink className="h-3 w-3" /> Directions
                </a>
                <a
                  href={buildGoogleMapsSearchUrl(focusPin.lat, focusPin.lng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: 'ghost', size: 'sm' })}
                >
                  Google Maps
                </a>
              </>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {addressSummary && (
            <p className="mb-2 rounded-md border bg-background px-3 py-2 text-xs text-muted-foreground">
              {addressSummary}
            </p>
          )}
          {validPins.length === 0 ? (
            <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
              <MapPin className="h-5 w-5 opacity-60" />
              <p>{emptyMessage}</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {validPins.map((pin) => {
                const isSelected = pin.id === (selectedId ?? validPins[0]?.id);
                const badgeClass = TONE_BADGE_CLASSES[pin.tone ?? 'neutral'];
                return (
                  <li key={pin.id}>
                    <button
                      type="button"
                      onClick={() => onSelect?.(pin.id)}
                      className={`w-full rounded-md border bg-background p-2.5 text-left text-xs transition ${
                        isSelected ? 'ring-2 ring-primary' : 'hover:bg-accent/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-medium text-foreground">{pin.label}</span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${badgeClass}`}
                        >
                          {pin.isStale
                            ? 'Last known / stale'
                            : pin.isApproximate
                              ? 'Approximate'
                              : pin.source || 'Location'}
                        </span>
                      </div>
                      {pin.sublabel && (
                        <p className="mt-0.5 text-muted-foreground">{pin.sublabel}</p>
                      )}
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                        <span>
                          {pin.lat.toFixed(6)}, {pin.lng.toFixed(6)}
                        </span>
                        {typeof pin.accuracyMeters === 'number' &&
                          Number.isFinite(pin.accuracyMeters) && (
                            <span>Accuracy ±{Math.round(pin.accuracyMeters)}m</span>
                          )}
                        {pin.updatedAt && Number.isFinite(Date.parse(pin.updatedAt)) && (
                          <span>Updated {new Date(pin.updatedAt).toLocaleString()}</span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    );
  }

  // Only center on real data when pins exist; otherwise keep zoom low without inventing a pin marker.
  const initialCenter = focusPin
    ? { lat: focusPin.lat, lng: focusPin.lng }
    : { lat: 20.5937, lng: 78.9629 };
  const initialZoom = focusPin ? 14 : 4;

  return (
    <div className={`relative ${className}`}>
      <APIProvider apiKey={apiKey} version="quarterly" onError={handleError}>
        <GoogleMap
          aria-label={title}
          mapId={mapId}
          defaultCenter={initialCenter}
          defaultZoom={initialZoom}
          minZoom={3}
          maxZoom={19}
          gestureHandling="cooperative"
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl
          zoomControl
          clickableIcons={false}
          onTilesLoaded={() => setReady(true)}
          onClick={(ev) => {
            if (!onMapClick || !ev.detail.latLng) return;
            const rawLat = ev.detail.latLng.lat;
            const rawLng = ev.detail.latLng.lng;
            if (!Number.isFinite(rawLat) || !Number.isFinite(rawLng)) return;
            const normLng = ((((rawLng + 180) % 360) + 360) % 360) - 180;
            if (isValidAdminCoord(rawLat, normLng)) {
              onMapClick(rawLat, normLng);
            }
          }}
        >
          <MapCameraController pins={validPins} selectedId={selectedId} fitTrigger={fitTrigger} />
          <MapOverlays circles={circles} polylines={polylines} />
          {validPins.map((pin) => {
            const isSelected = pin.id === selectedId;
            return (
              <AdvancedMarker
                key={pin.id}
                position={{ lat: pin.lat, lng: pin.lng }}
                title={pin.sublabel ? `${pin.label}: ${pin.sublabel}` : pin.label}
                onClick={onSelect ? () => onSelect(pin.id) : undefined}
                zIndex={pin.zIndex ?? (isSelected ? 100 : 1)}
              >
                <Pin
                  background={TONE_HEX[pin.tone ?? 'info']}
                  borderColor={isSelected ? '#111827' : '#ffffff'}
                  glyphColor="#ffffff"
                  glyphText={pin.glyphText}
                  scale={pin.scale ?? (isSelected ? 1.2 : 1)}
                />
              </AdvancedMarker>
            );
          })}
        </GoogleMap>
      </APIProvider>
      {!ready && (
        <div
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-muted p-4 text-center text-sm"
          role="status"
        >
          <RefreshCw className="h-5 w-5 animate-spin" />
          <p>Loading Google Maps...</p>
        </div>
      )}
      {ready && validPins.length === 0 && (
        <div className="pointer-events-none absolute inset-x-4 bottom-4 rounded-md border bg-background/95 px-3 py-2 text-center text-xs text-muted-foreground shadow-sm">
          {emptyMessage}
        </div>
      )}
    </div>
  );
}
