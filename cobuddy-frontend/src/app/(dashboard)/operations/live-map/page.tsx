'use client';

import { useMemo, useState } from 'react';
import { Navigation, RefreshCw, ShieldAlert } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useLiveMap } from '@/modules/operations/live-map/hooks/useLiveMap';
import { BookingGoogleMap } from '@/modules/operations/live-map/components/BookingGoogleMap';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { hasPermission } from '@/lib/auth/permissions';
import { useAuthStore } from '@/store/authStore';

export default function LiveMapPage() {
  const user = useAuthStore((state) => state.user);
  const permitted = hasPermission(user?.roles ?? [], 'live-map');
  const { markers, isLoading, isError, isFetching, refetch, updatedAt } = useLiveMap(permitted);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ARRIVING' | 'IN_PROGRESS' | 'EXTENDED'>(
    'ALL',
  );
  const [gpsFilter, setGpsFilter] = useState<'ALL' | 'LIVE' | 'STALE'>('ALL');

  const filteredMarkers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return markers.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (gpsFilter === 'LIVE' && !(item.liveLocation?.active && !item.liveLocation.isStale))
        return false;
      if (gpsFilter === 'STALE' && !(item.liveLocation?.active && item.liveLocation.isStale))
        return false;
      if (!q) return true;
      return (
        item.sessionId.toLowerCase().includes(q) ||
        item.companionName.toLowerCase().includes(q) ||
        item.userName.toLowerCase().includes(q)
      );
    });
  }, [markers, search, statusFilter, gpsFilter]);

  if (!permitted) {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive"
      >
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
        <div>
          <p className="font-semibold">Access Restricted</p>
          <p>
            Your role does not have permission to view live booking locations. All location views
            are audited.
          </p>
        </div>
      </div>
    );
  }

  const selected = filteredMarkers.find((item) => item.id === selectedId);
  if (isLoading) return <div role="status">Loading active bookings...</div>;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Live Booking Map" />
        <Button
          size="icon"
          variant="outline"
          title="Refresh bookings"
          aria-label="Refresh bookings"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          <RefreshCw className={isFetching ? 'animate-spin' : ''} />
        </Button>
      </div>
      {isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          {updatedAt
            ? 'Updates interrupted. Showing the last received bookings.'
            : 'Could not load active bookings.'}
          <Button variant="outline" onClick={() => void refetch()}>
            Retry
          </Button>
        </div>
      )}
      {updatedAt > 0 && (
        <p className="text-xs text-muted-foreground">
          Last received: {new Date(updatedAt).toLocaleTimeString()} · Access to live coordinates is
          audited.
        </p>
      )}
      <div
        className="flex flex-wrap items-center gap-2"
        role="search"
        aria-label="Filter live bookings"
      >
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search booking ref, companion, or customer..."
          className="h-9 min-w-[220px] flex-1 rounded-md border bg-background px-3 text-sm"
          aria-label="Search live bookings"
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="h-9 rounded-md border bg-background px-2.5 text-sm"
          aria-label="Filter by booking status"
        >
          <option value="ALL">All statuses</option>
          <option value="ARRIVING">Arriving</option>
          <option value="IN_PROGRESS">In progress</option>
          <option value="EXTENDED">Extended</option>
        </select>
        <select
          value={gpsFilter}
          onChange={(e) => setGpsFilter(e.target.value as typeof gpsFilter)}
          className="h-9 rounded-md border bg-background px-2.5 text-sm"
          aria-label="Filter by GPS state"
        >
          <option value="ALL">All GPS states</option>
          <option value="LIVE">Online / Live GPS</option>
          <option value="STALE">Stale GPS</option>
        </select>
      </div>
      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(240px,1fr)_minmax(0,2fr)]">
        <section aria-label="Active bookings" className="min-w-0">
          <h2 className="mb-3 text-base font-semibold">
            Active Sessions ({filteredMarkers.length})
          </h2>
          {markers.length >= 500 && (
            <p role="status" className="mb-3 text-sm text-amber-700 dark:text-amber-400">
              Showing the latest 500 sessions. Additional sessions may not be displayed.
            </p>
          )}
          {!isError && !filteredMarkers.length && (
            <p className="py-4 text-sm text-muted-foreground">No matching active sessions.</p>
          )}
          <ul className="divide-y">
            {filteredMarkers.map((item) => (
              <li key={item.id} className="py-3">
                <button
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  aria-pressed={selectedId === item.id}
                  className={`w-full min-w-0 space-y-2 rounded-sm p-2 text-left focus-visible:outline-2 ${selectedId === item.id ? 'bg-muted' : 'hover:bg-muted/60'}`}
                >
                  <span className="block break-all text-sm font-medium">{item.sessionId}</span>
                  <span className="block break-words text-xs text-muted-foreground">
                    {item.companionName} / {item.userName}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant={item.status === 'ARRIVING' ? 'outline' : 'secondary'}>
                      {item.status.replaceAll('_', ' ')}
                    </Badge>
                    {item.liveLocation?.active ? (
                      <Badge variant={item.liveLocation.isStale ? 'destructive' : 'default'}>
                        {item.liveLocation.isStale
                          ? `GPS Stale (${item.liveLocation.ageSeconds ?? 0}s)`
                          : `GPS Live · ${item.liveLocation.actorType || 'DEVICE'}`}
                      </Badge>
                    ) : item.liveLocation && !item.liveLocation.active ? (
                      <Badge variant="outline">
                        GPS Stopped ({item.liveLocation.reason || 'revoked'})
                      </Badge>
                    ) : (
                      <Badge variant="outline">GPS Unavailable</Badge>
                    )}
                  </div>
                  {item.liveLocation?.active &&
                    item.liveLocation.updatedAt &&
                    Number.isFinite(Date.parse(item.liveLocation.updatedAt)) && (
                      <span className="block text-xs text-muted-foreground">
                        Last ping: {new Date(item.liveLocation.updatedAt).toLocaleTimeString()}
                        {item.liveLocation.accuracy
                          ? ` (±${Math.round(item.liveLocation.accuracy)}m)`
                          : ''}
                      </span>
                    )}
                  {item.latitude === null && (
                    <span className="block text-xs text-muted-foreground">
                      Venue location unavailable
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
        <div className="min-w-0">
          <BookingGoogleMap
            markers={filteredMarkers}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
          {selected && (
            <section aria-label="Selected booking telemetry" className="space-y-3 border-b py-4">
              <h3 className="break-all text-sm font-semibold">{selected.sessionId}</h3>
              <div className="space-y-1 text-sm text-muted-foreground">
                <p>
                  GPS Consent:{' '}
                  <strong className="text-foreground">
                    {selected.liveLocation?.active && selected.liveLocation.consentGranted
                      ? `Active (${selected.liveLocation.actorType || 'Device'})`
                      : selected.liveLocation && !selected.liveLocation.consentGranted
                        ? `Stopped / Revoked (${selected.liveLocation.reason || 'stopped'})`
                        : 'Not Shared / Unavailable'}
                  </strong>
                </p>
                {selected.liveLocation?.active && selected.liveLocation.latitude !== undefined ? (
                  <p>
                    Device GPS: {selected.liveLocation.latitude.toFixed(6)},{' '}
                    {selected.liveLocation.longitude?.toFixed(6)}
                    {selected.liveLocation.accuracy
                      ? ` · Accuracy ±${Math.round(selected.liveLocation.accuracy)}m`
                      : ''}
                    {selected.liveLocation.updatedAt &&
                    Number.isFinite(Date.parse(selected.liveLocation.updatedAt))
                      ? ` · Updated ${new Date(selected.liveLocation.updatedAt).toLocaleTimeString()} (${selected.liveLocation.isStale ? `STALE ${selected.liveLocation.ageSeconds}s` : `${selected.liveLocation.ageSeconds ?? 0}s ago`})`
                      : ''}
                  </p>
                ) : null}
                <p>
                  {selected.venueLatitude !== null && selected.venueLongitude !== null
                    ? `Venue coordinates: ${selected.venueLatitude.toFixed(6)}, ${selected.venueLongitude.toFixed(6)}`
                    : 'Venue location unavailable'}
                </p>
              </div>
              {selected.latitude !== null && selected.longitude !== null && (
                <a
                  className={buttonVariants({ variant: 'outline' })}
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${selected.latitude},${selected.longitude}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Navigation /> Directions to{' '}
                  {selected.liveLocation?.active ? 'live location' : 'venue'}
                </a>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
