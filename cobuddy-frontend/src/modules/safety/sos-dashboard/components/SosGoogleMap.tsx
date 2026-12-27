'use client';

import { useMemo, useState } from 'react';
import { ExternalLink, LocateFixed, Navigation } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { GoogleMapCanvas } from '@/components/maps/GoogleMapCanvas';
import type { AdminMapPin } from '@/components/maps/mapConfig';
import { getSosMapLinks, getSosPosition, SOS_STATUS_LABELS } from '../location';
import type { SosAlert } from '../types';

export function SosGoogleMap({
  alerts,
  selected,
  onSelect,
  onClearSelection,
}: {
  alerts: SosAlert[];
  selected: SosAlert | undefined;
  onSelect: (id: string) => void;
  onClearSelection: () => void;
}) {
  const [fitRequest, setFitRequest] = useState(0);

  const pins = useMemo<AdminMapPin[]>(
    () =>
      alerts.flatMap((alert, index) => {
        const position = getSosPosition(alert);
        if (!position) return [];
        const urgent = alert.status === 'ACTIVE' || alert.status === 'ESCALATED';
        return [
          {
            id: alert.id,
            label: `${index + 1}. ${alert.userName}`,
            sublabel: SOS_STATUS_LABELS[alert.status],
            lat: position.lat,
            lng: position.lng,
            source: 'SOS reported GPS',
            updatedAt: alert.timestamp ?? null,
            tone: urgent ? 'danger' : 'warning',
            glyphText: String(index + 1),
            zIndex: selected?.id === alert.id ? 1000 : alert.status === 'ACTIVE' ? 100 : 1,
            scale: selected?.id === alert.id ? 1.25 : 1,
          },
        ];
      }),
    [alerts, selected?.id],
  );

  const locatedCount = pins.length;
  const position = selected ? getSosPosition(selected) : null;
  const links = selected ? getSosMapLinks(selected) : null;

  return (
    <section aria-label="Live SOS map" className="min-w-0">
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-2 pb-3">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-base font-semibold">Live map</h2>
          <span className="text-xs text-muted-foreground">{locatedCount} located</span>
        </div>
        <Button
          variant="outline"
          size="icon"
          title="Fit all alert locations"
          aria-label="Fit all alert locations"
          disabled={!locatedCount}
          onClick={() => {
            onClearSelection();
            setFitRequest((value) => value + 1);
          }}
        >
          <LocateFixed />
        </Button>
      </div>
      <div className="relative h-[360px] overflow-hidden rounded-lg border bg-muted sm:h-[480px] lg:h-[560px]">
        <GoogleMapCanvas
          title="SOS alert locations on Google Maps"
          pins={pins}
          selectedId={selected?.id ?? null}
          onSelect={onSelect}
          fitTrigger={fitRequest}
          emptyMessage="No active SOS alerts with GPS coordinates."
        />
      </div>
      {locatedCount < alerts.length && (
        <p className="mt-2 text-sm text-amber-700 dark:text-amber-400" role="status">
          Location unavailable for {alerts.length - locatedCount} alert(s).
        </p>
      )}
      {selected && (
        <div className="space-y-3 border-b py-4" aria-label="Selected alert location">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 break-words">
              <p className="font-medium">{selected.userName}</p>
              <p className="text-sm text-muted-foreground">
                {selected.sessionId || 'No linked session'}
              </p>
            </div>
            <span className="text-xs font-medium">{SOS_STATUS_LABELS[selected.status]}</span>
          </div>
          <p className="text-sm text-muted-foreground">
            {position
              ? `Reported location: ${position.lat.toFixed(6)}, ${position.lng.toFixed(6)}`
              : 'Location unavailable'}
          </p>
          {links && (
            <div className="flex flex-wrap gap-2">
              <a
                href={links.directions}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: 'outline' })}
              >
                <Navigation /> Directions
              </a>
              <a
                href={links.map}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: 'outline' })}
              >
                <ExternalLink /> Google Maps
              </a>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
