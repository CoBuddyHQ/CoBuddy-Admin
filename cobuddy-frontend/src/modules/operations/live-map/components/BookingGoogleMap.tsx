'use client';

import { useMemo, useState } from 'react';
import { LocateFixed } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { GoogleMapCanvas } from '@/components/maps/GoogleMapCanvas';
import type { AdminMapCircle, AdminMapPin, AdminMapPolyline } from '@/components/maps/mapConfig';
import { LiveBookingMarker } from '../types';

type LocatedBooking = LiveBookingMarker & { latitude: number; longitude: number };

export function BookingGoogleMap({
  markers,
  selectedId,
  onSelect,
}: {
  markers: LiveBookingMarker[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [fit, setFit] = useState(0);

  const located = useMemo(
    () =>
      markers.filter(
        (item): item is LocatedBooking => item.latitude !== null && item.longitude !== null,
      ),
    [markers],
  );

  const selected = located.find((m) => m.id === selectedId);

  const pins = useMemo<AdminMapPin[]>(() => {
    const list: AdminMapPin[] = located.map((item) => {
      const isLiveGps = Boolean(item.liveLocation?.active);
      const isFreshLive = isLiveGps && !item.liveLocation?.isStale;
      const sourceLabel = isLiveGps
        ? isFreshLive
          ? `Live ${item.liveLocation?.actorType || 'GPS'}`
          : 'Last known / stale GPS'
        : 'Venue pin';
      return {
        id: item.id,
        label: item.sessionId,
        sublabel: `${item.companionName} / ${item.userName} · ${sourceLabel}`,
        lat: item.latitude,
        lng: item.longitude,
        source: sourceLabel,
        accuracyMeters: item.liveLocation?.accuracy ?? null,
        updatedAt: item.liveLocation?.updatedAt ?? null,
        isStale: Boolean(isLiveGps && item.liveLocation?.isStale),
        isApproximate: !isLiveGps,
        tone: isFreshLive ? 'success' : isLiveGps ? 'warning' : 'neutral',
        zIndex: selectedId === item.id ? 100 : 1,
      };
    });

    if (
      selected &&
      selected.liveLocation?.active &&
      selected.venueLatitude !== null &&
      selected.venueLongitude !== null
    ) {
      list.push({
        id: `${selected.id}:venue`,
        label: `${selected.sessionId} (Venue)`,
        sublabel: 'Selected public meeting venue',
        lat: Number(selected.venueLatitude),
        lng: Number(selected.venueLongitude),
        source: 'Verified venue pin',
        isApproximate: false,
        tone: 'info',
        zIndex: 90,
      });
    }
    return list;
  }, [located, selected, selectedId]);

  const circles = useMemo<AdminMapCircle[]>(() => {
    const live = selected?.liveLocation;
    if (
      !selected ||
      !live?.active ||
      typeof live.latitude !== 'number' ||
      typeof live.longitude !== 'number'
    ) {
      return [];
    }
    const acc =
      typeof live.accuracy === 'number' && Number.isFinite(live.accuracy) && live.accuracy > 0
        ? Math.min(live.accuracy, 2000)
        : 0;
    if (!acc) return [];
    const color = live.isStale ? '#d97706' : '#15803d';
    return [
      {
        id: `${selected.id}:acc`,
        center: { lat: live.latitude, lng: live.longitude },
        radiusMeters: acc,
        strokeColor: color,
        fillColor: color,
        fillOpacity: 0.14,
      },
    ];
  }, [selected]);

  const polylines = useMemo<AdminMapPolyline[]>(() => {
    const live = selected?.liveLocation;
    if (
      !selected ||
      !live?.active ||
      typeof live.latitude !== 'number' ||
      typeof live.longitude !== 'number' ||
      selected.venueLatitude === null ||
      selected.venueLongitude === null
    ) {
      return [];
    }
    return [
      {
        id: `${selected.id}:line`,
        path: [
          { lat: live.latitude, lng: live.longitude },
          { lat: Number(selected.venueLatitude), lng: Number(selected.venueLongitude) },
        ],
        strokeColor: '#0284c7',
        strokeWeight: 3,
        geodesic: true,
      },
    ];
  }, [selected]);

  return (
    <section aria-label="Booking venue map" className="min-w-0">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Live Map &amp; Venues ({located.length})</h2>
        <Button
          size="icon"
          variant="outline"
          title="Fit all booking venues"
          aria-label="Fit all booking venues"
          disabled={!located.length}
          onClick={() => {
            onSelect(null);
            setFit((value) => value + 1);
          }}
        >
          <LocateFixed />
        </Button>
      </div>
      <div className="relative h-[360px] overflow-hidden rounded-md border bg-muted sm:h-[480px] lg:h-[560px]">
        <GoogleMapCanvas
          title="Active booking venues on Google Maps"
          pins={pins}
          selectedId={selectedId}
          onSelect={(id) => onSelect(id.endsWith(':venue') ? id.replace(/:venue$/, '') : id)}
          fitTrigger={fit}
          circles={circles}
          polylines={polylines}
          emptyMessage="No active bookings with venue coordinates yet."
        />
      </div>
      {located.length < markers.length && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          Venue location unavailable for {markers.length - located.length} booking(s).
        </p>
      )}
    </section>
  );
}
