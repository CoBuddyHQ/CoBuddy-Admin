'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { APIProvider, Map, AdvancedMarker, Pin, useMap } from '@vis.gl/react-google-maps';
import { LocateFixed, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  InteractiveOsmFallbackMap,
  useGoogleMapAvailability,
} from '@/components/maps/InteractiveOsmFallbackMap';
import { LiveBookingMarker } from '../types';

type LocatedBooking = LiveBookingMarker & { latitude: number; longitude: number };

function Camera({
  markers,
  selectedId,
  fit,
}: {
  markers: LocatedBooking[];
  selectedId: string | null;
  fit: number;
}) {
  const map = useMap();
  const lastFit = useRef<number | null>(null);
  const selected = markers.find((item) => item.id === selectedId);
  const lat = selected?.latitude;
  const lng = selected?.longitude;
  useEffect(() => {
    if (!map || !markers.length || lastFit.current === fit) return;
    lastFit.current = fit;
    if (markers.length === 1)
      map.moveCamera({ center: { lat: markers[0].latitude, lng: markers[0].longitude }, zoom: 14 });
    else {
      const bounds = new google.maps.LatLngBounds();
      markers.forEach((item) => bounds.extend({ lat: item.latitude, lng: item.longitude }));
      map.fitBounds(bounds, 48);
    }
  }, [map, markers, fit]);
  useEffect(() => {
    if (map && lat !== undefined && lng !== undefined)
      map.moveCamera({ center: { lat, lng }, zoom: 15 });
  }, [map, selectedId, lat, lng]);
  return null;
}

function RouteAndAccuracyOverlay({ selected }: { selected?: LocatedBooking }) {
  const map = useMap();
  const live = selected?.liveLocation;
  const hasLive =
    Boolean(live?.active) &&
    typeof live?.latitude === 'number' &&
    typeof live?.longitude === 'number';
  const hasVenue =
    selected?.venueLatitude !== null &&
    selected?.venueLatitude !== undefined &&
    selected?.venueLongitude !== null &&
    selected?.venueLongitude !== undefined;

  useEffect(() => {
    if (!map || !selected || !hasLive) return;
    const liveLat = Number(live!.latitude);
    const liveLng = Number(live!.longitude);
    const acc =
      typeof live?.accuracy === 'number' && Number.isFinite(live.accuracy) && live.accuracy > 0
        ? Math.min(live.accuracy, 2000)
        : 0;
    const circle =
      acc > 0
        ? new google.maps.Circle({
            map,
            center: { lat: liveLat, lng: liveLng },
            radius: acc,
            strokeColor: live?.isStale ? '#d97706' : '#15803d',
            strokeOpacity: 0.7,
            strokeWeight: 1.5,
            fillColor: live?.isStale ? '#d97706' : '#15803d',
            fillOpacity: 0.14,
          })
        : null;
    const polyline = hasVenue
      ? new google.maps.Polyline({
          map,
          path: [
            { lat: liveLat, lng: liveLng },
            { lat: Number(selected.venueLatitude), lng: Number(selected.venueLongitude) },
          ],
          strokeColor: '#0284c7',
          strokeOpacity: 0.9,
          strokeWeight: 3,
          geodesic: true,
        })
      : null;
    return () => {
      circle?.setMap(null);
      polyline?.setMap(null);
    };
  }, [map, selected, hasLive, hasVenue, live]);
  return null;
}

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
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() || '';
  const hasKey = Boolean(key);
  const { ready, setReady, failed, setFailed } = useGoogleMapAvailability(hasKey);

  const located = useMemo(
    () =>
      markers.filter(
        (item): item is LocatedBooking => item.latitude !== null && item.longitude !== null,
      ),
    [markers],
  );

  const fallbackPins = useMemo(
    () =>
      located.map((item) => {
        const hasLive = Boolean(item.liveLocation?.active);
        const gpsTag = hasLive
          ? item.liveLocation?.isStale
            ? 'GPS stale'
            : `Live ${item.liveLocation?.actorType || 'GPS'}`
          : 'Venue pin only';
        return {
          id: item.id,
          label: item.sessionId,
          sublabel: `${item.companionName} / ${item.userName} · ${gpsTag}`,
          lat: item.latitude,
          lng: item.longitude,
          tone: (hasLive && !item.liveLocation?.isStale ? 'success' : 'warning') as
            'warning' | 'success',
        };
      }),
    [located],
  );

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
        {hasKey && !failed && (
          <APIProvider apiKey={key} version="quarterly" onError={() => setFailed(true)}>
            <Map
              aria-label="Active booking venues on Google Maps"
              mapId={process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID'}
              defaultCenter={{ lat: 22.5, lng: 79 }}
              defaultZoom={5}
              maxZoom={19}
              gestureHandling="cooperative"
              mapTypeControl={false}
              streetViewControl={false}
              fullscreenControl
              zoomControl
              clickableIcons={false}
              onTilesLoaded={() => setReady(true)}
            >
              <Camera markers={located} selectedId={selectedId} fit={fit} />
              <RouteAndAccuracyOverlay selected={located.find((m) => m.id === selectedId)} />
              {located.map((item) => {
                const isLiveGps = Boolean(item.liveLocation?.active);
                const isFreshLive = isLiveGps && !item.liveLocation?.isStale;
                const showVenuePin =
                  selectedId === item.id &&
                  isLiveGps &&
                  item.venueLatitude !== null &&
                  item.venueLongitude !== null;
                return (
                  <div key={item.id}>
                    <AdvancedMarker
                      position={{ lat: item.latitude, lng: item.longitude }}
                      title={`${item.sessionId}: ${isLiveGps ? (isFreshLive ? 'Live GPS' : 'Stale GPS') : 'Venue Pin'}`}
                      onClick={() => onSelect(item.id)}
                      zIndex={selectedId === item.id ? 100 : 1}
                    >
                      <Pin
                        background={isFreshLive ? '#15803d' : isLiveGps ? '#d97706' : '#475569'}
                        borderColor={selectedId === item.id ? '#111827' : '#ffffff'}
                        glyphColor="#ffffff"
                      />
                    </AdvancedMarker>
                    {showVenuePin && (
                      <AdvancedMarker
                        position={{
                          lat: Number(item.venueLatitude),
                          lng: Number(item.venueLongitude),
                        }}
                        title={`${item.sessionId}: Meeting Venue`}
                        zIndex={90}
                      >
                        <Pin background="#0284c7" borderColor="#ffffff" glyphColor="#ffffff" />
                      </AdvancedMarker>
                    )}
                  </div>
                );
              })}
            </Map>
          </APIProvider>
        )}
        {hasKey && !failed && !ready && (
          <div
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-muted p-6 text-center"
            role="status"
          >
            <RefreshCw className="h-5 w-5 animate-spin" />
            <p>Loading Google Maps...</p>
          </div>
        )}
        {(!hasKey || failed) && (
          <div className="flex h-full flex-col">
            <p
              role="status"
              className="border-b bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
            >
              {!hasKey
                ? 'Google Maps key not configured — showing OpenStreetMap fallback.'
                : 'Google Maps unavailable or demo quota reached — showing OpenStreetMap fallback.'}
            </p>
            <div className="min-h-0 flex-1">
              <InteractiveOsmFallbackMap
                title="Active booking venues on OpenStreetMap"
                pins={fallbackPins}
                selectedId={selectedId}
                onSelect={(id) => onSelect(id)}
                emptyMessage="No active bookings with venue coordinates yet."
              />
            </div>
          </div>
        )}
      </div>
      {located.length < markers.length && (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          Venue location unavailable for {markers.length - located.length} booking(s).
        </p>
      )}
    </section>
  );
}
