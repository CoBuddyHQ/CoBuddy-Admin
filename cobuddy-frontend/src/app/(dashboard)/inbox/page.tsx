'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useQueries } from '@tanstack/react-query';
import {
  ArrowUpRight,
  RefreshCw,
  Siren,
  Fingerprint,
  UserRoundPlus,
  Flag,
  Star,
  Scale,
  Wallet,
  MessagesSquare,
  Megaphone,
  Search,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/authStore';
import type { StaffUser } from '@/types/role.types';
import { queues, canOpen } from '@/modules/inbox/queues';
import screens from '@/modules/inbox/screens.json';

const icons = [
  Siren,
  Fingerprint,
  UserRoundPlus,
  Flag,
  Star,
  Scale,
  Wallet,
  MessagesSquare,
  Megaphone,
];
const shortcuts = [
  ['Active sessions', '/operations/active-sessions'],
  ['Disputes', '/bookings/disputes'],
  ['Incidents', '/safety/incidents'],
  ['Refunds', '/financial/refunds'],
  ['Privacy requests', '/legal/data-privacy'],
  ['Customers', '/customers'],
  ['Companions', '/companions'],
  ['Venues', '/operations/venues'],
  ['Training', '/platform-config/training'],
  ['App settings', '/system/app-configs'],
  ['Staff', '/system/employees'],
];
export default function Inbox() {
  const staff = useAuthStore((s) => s.user);
  const [map, setMap] = useState(false);
  if (!staff) return null;
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 pb-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-amber-500" />
            Mobile operations
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">Request inbox</h1>
        </div>
        <div className="flex rounded-lg border bg-muted p-1">
          {['Requests', 'App screens'].map((label, i) => (
            <button
              key={label}
              aria-pressed={map === !!i}
              onClick={() => setMap(!!i)}
              className="rounded-md px-4 py-2 text-sm font-medium text-muted-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm"
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      {map ? <ScreenGuide staff={staff} /> : <Queues staff={staff} />}
    </div>
  );
}

function Queues({ staff }: { staff: StaffUser }) {
  const visible = queues
    .map((q, i) => ({ ...q, Icon: icons[i] }))
    .filter((q) => canOpen(staff, q.route));
  const results = useQueries({
    queries: visible.map((q) => ({
      queryKey: ['inbox', staff.id, staff.roles, staff.cityScope, q.route],
      queryFn: () => q.count(staff),
      retry: 1,
      refetchOnMount: 'always' as const,
      refetchInterval: 30000,
    })),
  });
  const links = shortcuts.filter(([, route]) => canOpen(staff, route));
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <p>Counts reflect records received by Admin. Updates every 30 seconds.</p>
        {visible.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            disabled={results.some((r) => r.isFetching)}
            onClick={() => results.forEach((r) => void r.refetch())}
          >
            <RefreshCw className="mr-2 size-4" />
            Refresh
          </Button>
        )}
      </div>
      <section
        aria-label="Work queues"
        className="divide-y overflow-hidden rounded-2xl border bg-card shadow-sm"
      >
        {!visible.length && (
          <p className="p-6">
            No request queues for this role. Use the app screen guide or your assigned tools.
          </p>
        )}
        {visible.map(({ route, title, hint, Icon }, i) => {
          const result = results[i];
          const busy = !!result.data && !result.isError;
          return (
            <div
              key={route}
              role="group"
              aria-label={title}
              className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-6"
            >
              <div
                className={
                  'grid size-10 place-items-center rounded-xl ' +
                  (busy && route.includes('sos')
                    ? 'bg-red-100 text-red-800'
                    : 'bg-muted text-muted-foreground')
                }
              >
                <Icon className="size-5" />
              </div>
              <Link href={route} prefetch={false} className="min-w-32 flex-1 hover:underline">
                <h2 className="text-base font-semibold">{title}</h2>
                <p className="text-sm text-muted-foreground">{hint}</p>
              </Link>
              <div className="ml-auto flex items-center gap-3">
                {result.isError ? (
                  <>
                    <span role="status" className="text-sm">
                      Unavailable
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={result.isFetching}
                      onClick={() => void result.refetch()}
                    >
                      Retry
                    </Button>
                  </>
                ) : (
                  <span
                    className={
                      'min-w-10 rounded-full px-3 py-1 text-center text-sm font-semibold tabular-nums ' +
                      (busy ? 'bg-amber-100 text-amber-950' : 'bg-muted text-muted-foreground')
                    }
                  >
                    {result.data ?? '…'}
                  </span>
                )}
                <Link
                  prefetch={false}
                  href={route}
                  aria-label={'Open ' + title}
                  className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted"
                >
                  Open <ArrowUpRight className="size-4" />
                </Link>
              </div>
            </div>
          );
        })}
      </section>
      {links.length > 0 && (
        <section>
          <h2 className="mb-3 font-semibold">More tools</h2>
          <div className="flex flex-wrap gap-2">
            {links.map(([label, href]) => (
              <Link
                prefetch={false}
                key={href}
                href={href}
                className="rounded-lg border bg-card px-4 py-2 text-sm hover:bg-muted"
              >
                {label}
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

const readable = (name: string) =>
  name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2');
function ScreenGuide({ staff }: { staff: StaffUser }) {
  const [app, setApp] = useState('Customer');
  const [term, setTerm] = useState('');
  const [kind, setKind] = useState('');
  const match = (value: string) =>
    value.toLowerCase().replace(/\s/g, '').includes(term.toLowerCase().replace(/\s/g, ''));
  const rows = screens
    .filter((row) => row.app === app && (!kind || kind === row.kind))
    .map((row) => ({
      ...row,
      screens: row.screens.filter((name) => match(name + 'Screen') || match(row.area)),
    }))
    .filter((row) => row.screens.length);
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Find the team responsible for a mobile screen. This guide includes self-service screens and
        does not confirm delivery of individual requests.
      </p>
      <div className="flex flex-wrap gap-3">
        <select
          aria-label="Mobile app"
          value={app}
          onChange={(e) => setApp(e.target.value)}
          className="rounded-lg border bg-background p-2 text-sm"
        >
          <option>Customer</option>
          <option>Companion</option>
        </select>
        <select
          aria-label="Action type"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          className="rounded-lg border bg-background p-2 text-sm"
        >
          <option value="">All actions</option>
          {['Review', 'Monitor', 'Configure', 'Self-service'].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <label className="flex min-w-48 flex-1 items-center gap-2 rounded-lg border bg-background px-3">
          <Search className="size-4" />
          <input
            type="search"
            aria-label="Find a screen"
            className="w-full bg-transparent py-2 text-sm"
            placeholder="Search by screen or feature"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </label>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {rows.reduce((n, r) => n + r.screens.length, 0)} matching screens
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {rows.map((row) => (
          <article key={row.area} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">{row.area}</h2>
              <span className="rounded-full bg-muted px-3 py-1 text-xs">{row.kind}</span>
            </div>
            <p className="text-sm">{row.action}</p>
            <p className="mb-2 text-sm leading-6 text-muted-foreground">
              {row.screens.map(readable).join(' · ')}
            </p>
            {row.route &&
              (canOpen(staff, row.route) ? (
                <Link
                  prefetch={false}
                  className="mt-auto flex items-center gap-1 text-sm font-semibold hover:underline"
                  href={row.route}
                >
                  Open {row.area.toLowerCase()} <ArrowUpRight className="size-4" />
                </Link>
              ) : (
                <p className="mt-auto text-xs text-muted-foreground">Requires another staff role</p>
              ))}
          </article>
        ))}
      </div>
    </>
  );
}
