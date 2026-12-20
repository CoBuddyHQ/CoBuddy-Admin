'use client';
import { useState } from 'react';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { useAppeals } from '@/modules/moderation/appeals/hooks/useAppeals';
import type { AppealItem, Decision } from '@/modules/moderation/appeals/types';

export default function AppealsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('OPEN');
  const { appeals, pages, isLoading, isError, refetch, resolve, saving, isFetching } = useAppeals(
    page,
    status,
  );
  if (!isFetching && !isError && page > pages) setPage(pages);
  return (
    <div className="space-y-5">
      <PageHeader
        title="Ban appeals"
        description="Compare the original restriction with the appeal before recording a decision."
      />
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Appeal status"
          className="rounded-lg border bg-background p-2"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All appeals</option>
          {['OPEN', 'REVIEWING', 'APPROVED', 'REJECTED', 'CLOSED'].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        {pages > 1 && (
          <>
            <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            {page} / {pages}
            <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </>
        )}
      </div>
      {isError ? (
        <p role="alert">
          Could not load appeals. <Button onClick={() => void refetch()}>Retry</Button>
        </p>
      ) : isLoading ? (
        <p>Loading appeals…</p>
      ) : !appeals.length ? (
        <p>No matching appeals.</p>
      ) : (
        appeals.map((item) => (
          <Appeal
            key={item.id + item.status}
            item={item}
            resolve={resolve}
            disabled={saving || isFetching}
          />
        ))
      )}
    </div>
  );
}
function Appeal({
  item,
  resolve,
  disabled,
}: {
  item: AppealItem;
  resolve: (input: Decision) => void;
  disabled: boolean;
}) {
  const [note, setNote] = useState('');
  const decide = (status: Decision['status']) => {
    if (
      window.confirm(
        status === 'APPROVED'
          ? 'Approve the appeal and lift this ban?'
          : 'Reject the appeal and keep this ban?',
      )
    )
      resolve({ id: item.id, status, reviewNote: note.trim() });
  };
  return (
    <article className="space-y-4 break-words rounded-xl border bg-card p-5 text-sm">
      <div className="flex flex-wrap justify-between gap-2">
        <strong>
          {item.status} · {new Date(item.createdAt).toLocaleString()}
        </strong>
        <span>
          {item.ban?.userType} {item.ban?.userId}
        </span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <h2 className="mb-1 font-semibold">Original ban reason</h2>
          <p>{item.ban?.reason || 'Unavailable'}</p>
        </div>
        <div>
          <h2 className="mb-1 font-semibold">Appeal statement</h2>
          <p>{item.appealReason}</p>
        </div>
      </div>
      {item.reviewNote && <p>{item.reviewNote}</p>}
      {item.ban?.liftedAt ? (
        <p>Ban already lifted</p>
      ) : (
        item.ban &&
        ['OPEN', 'REVIEWING'].includes(item.status) && (
          <>
            <label className="block">
              Decision reason
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-2 block w-full rounded-md border bg-background p-2"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button disabled={disabled || !note.trim()} onClick={() => decide('APPROVED')}>
                Approve and lift ban
              </Button>
              <Button
                variant="outline"
                disabled={disabled || !note.trim()}
                onClick={() => decide('REJECTED')}
              >
                Reject and keep ban
              </Button>
            </div>
          </>
        )
      )}
    </article>
  );
}
