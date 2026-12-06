'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, MapPin } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';

export interface FallbackMapPin {
  id: string;
  label: string;
  sublabel?: string;
  lat: number;
  lng: number;
  tone?: 'danger' | 'warning' | 'success';
}

export function useGoogleMapAvailability(hasKey: boolean) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!hasKey || ready || failed) return;
    const timer = window.setTimeout(() => setFailed(true), 12000);
    return () => window.clearTimeout(timer);
  }, [hasKey, ready, failed]);

  useEffect(() => {
    if (!hasKey) return;
    const host = window as Window & { gm_authFailure?: () => void };
    const previous = host.gm_authFailure;
    const handler = () => {
      setFailed(true);
      previous?.();
    };
    host.gm_authFailure = handler;
    return () => {
      if (host.gm_authFailure === handler) host.gm_authFailure = previous;
    };
  }, [hasKey]);

  return { ready, setReady, failed, setFailed };
}

function buildOsmEmbedUrl(pins: FallbackMapPin[], selectedId: string | null): string {
  const focus = pins.find((pin) => pin.id === selectedId) ?? pins[0];
  if (!focus) {
    return 'https://www.openstreetmap.org/export/embed.html?bbox=68.1%2C6.7%2C97.4%2C35.5&layer=mapnik';
  }

  let minLat = focus.lat;
  let maxLat = focus.lat;
  let minLng = focus.lng;
  let maxLng = focus.lng;

  if (!selectedId && pins.length > 1) {
    for (const pin of pins) {
      minLat = Math.min(minLat, pin.lat);
      maxLat = Math.max(maxLat, pin.lat);
      minLng = Math.min(minLng, pin.lng);
      maxLng = Math.max(maxLng, pin.lng);
    }
  }

  const latPad = Math.max(0.02, (maxLat - minLat) * 0.35);
  const lngPad = Math.max(0.02, (maxLng - minLng) * 0.35);
  const bbox = [
    (minLng - lngPad).toFixed(5),
    (minLat - latPad).toFixed(5),
    (maxLng + lngPad).toFixed(5),
    (maxLat + latPad).toFixed(5),
  ].join(',');

  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${focus.lat.toFixed(6)},${focus.lng.toFixed(6)}`;
}

const TONE_CLASSES: Record<NonNullable<FallbackMapPin['tone']>, string> = {
  danger: 'border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300',
  warning: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300',
  success: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
};

export function InteractiveOsmFallbackMap({
  title,
  pins,
  selectedId,
  onSelect,
  emptyMessage,
}: {
  title: string;
  pins: FallbackMapPin[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  emptyMessage: string;
}) {
  const focus = pins.find((pin) => pin.id === selectedId) ?? pins[0] ?? null;
  const embedUrl = buildOsmEmbedUrl(pins, selectedId);

  return (
    <div className="relative flex h-full w-full flex-col bg-muted/40">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-background/90 px-3 py-2 text-xs">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <MapPin className="h-3.5 w-3.5 text-primary" />
          <span className="font-medium text-foreground">OpenStreetMap Live View</span>
          <span>({pins.length} pinned)</span>
        </div>
        {focus && (
          <a
            href={`https://www.openstreetmap.org/?mlat=${focus.lat.toFixed(6)}&mlon=${focus.lng.toFixed(6)}#map=15/${focus.lat.toFixed(6)}/${focus.lng.toFixed(6)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonVariants({ variant: 'ghost', size: 'sm' })}
          >
            <ExternalLink className="h-3.5 w-3.5" /> Open full map
          </a>
        )}
      </div>

      <div className="relative flex-1 bg-muted">
        <iframe
          title={title}
          src={embedUrl}
          className="h-full w-full border-0"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
        {!pins.length && (
          <div className="pointer-events-none absolute inset-x-4 bottom-4 rounded-md border bg-background/90 px-3 py-2 text-center text-xs text-muted-foreground shadow-sm">
            {emptyMessage}
          </div>
        )}
      </div>

      {pins.length > 0 && (
        <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto border-t bg-background/95 p-2">
          {pins.map((pin) => {
            const active = pin.id === (selectedId ?? pins[0]?.id);
            const toneClass = TONE_CLASSES[pin.tone ?? 'success'];
            return (
              <button
                key={pin.id}
                type="button"
                onClick={() => onSelect(pin.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  active ? 'ring-2 ring-primary' : 'opacity-85 hover:opacity-100'
                } ${toneClass}`}
              >
                <span className="max-w-[160px] truncate">{pin.label}</span>
                <span className="text-[10px] opacity-75">
                  {pin.lat.toFixed(2)}, {pin.lng.toFixed(2)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
