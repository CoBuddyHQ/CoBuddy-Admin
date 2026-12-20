'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/layout/PageHeader';
import { useReviews } from '@/modules/moderation/reviews/hooks/useReviews';
import type { ReviewItem } from '@/modules/moderation/reviews/types';

const filters = {
  PENDING: 'Pending',
  FLAGGED: 'Flagged',
  APPROVED: 'Approved',
  REMOVED: 'Removed',
  ALL: 'All reviews',
};
export default function ReviewsPage() {
  const [status, setStatus] = useState<keyof typeof filters>('PENDING');
  const [page, setPage] = useState(1);
  const { reviews, pages, isLoading, isError, isFetching, refetch, moderateReview, saving } =
    useReviews(page, status);
  if (!isFetching && !isError && page > pages) setPage(pages);
  return (
    <div className="space-y-5">
      <PageHeader
        title="Review moderation"
        description="Decisions apply to the Admin record. Mobile visibility is managed separately."
      />
      <div className="flex flex-wrap items-center gap-2">
        {Object.entries(filters).map(([value, label]) => (
          <Button
            key={value}
            size="sm"
            aria-pressed={value === status}
            variant={value === status ? 'default' : 'outline'}
            onClick={() => {
              setPage(1);
              setStatus(value as keyof typeof filters);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {isError ? (
        <div role="alert">
          Could not load reviews. <Button onClick={() => void refetch()}>Retry</Button>
        </div>
      ) : isLoading ? (
        <p role="status">Loading reviews…</p>
      ) : reviews.length === 0 ? (
        <p className="rounded-xl border p-8 text-center">No reviews in this view.</p>
      ) : (
        reviews.map((item) => (
          <ReviewCard
            key={item.id + item.status}
            item={item}
            disabled={saving || isFetching}
            submit={moderateReview}
          />
        ))
      )}
      {pages > 1 && (
        <div className="flex items-center justify-between">
          <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>{' '}
          Page {page} of {pages}{' '}
          <Button variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
function ReviewCard({
  item,
  disabled,
  submit,
}: {
  item: ReviewItem;
  disabled: boolean;
  submit: (input: { id: string; action: 'REMOVE' | 'APPROVE'; warning?: string }) => void;
}) {
  const [reason, setReason] = useState('');
  const [action, setAction] = useState<'REMOVE' | 'APPROVE' | null>(null);
  return (
    <article className="space-y-3 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <strong>{item.rating} / 5</strong>
        <span className="rounded-full bg-muted px-3 py-1">{filters[item.status]}</span>
        <time className="text-muted-foreground">{new Date(item.timestamp).toLocaleString()}</time>
      </div>
      <p className="break-all text-xs text-muted-foreground">
        From {item.reviewerId} to {item.revieweeId}
      </p>
      <p className="whitespace-pre-wrap break-words">{item.text || 'Rating only'}</p>
      {item.tags.length > 0 && <p className="break-words text-sm">{item.tags.join(' · ')}</p>}
      {item.flagReason && <p className="break-words text-sm">Moderator note — {item.flagReason}</p>}
      {item.status !== 'REMOVED' &&
        (action ? (
          <div className="space-y-3 rounded-lg bg-muted p-3">
            {action === 'REMOVE' ? (
              <label className="block text-sm">
                Reason for removal
                <textarea
                  className="mt-1 block w-full rounded-md border bg-background p-2"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
            ) : (
              <p>Approve this review in Admin?</p>
            )}
            <div className="flex gap-2">
              <Button
                disabled={disabled || (action === 'REMOVE' && !reason.trim())}
                onClick={() => submit({ id: item.id, action, warning: reason.trim() })}
              >
                {action === 'REMOVE' ? 'Confirm removal' : 'Confirm approval'}
              </Button>
              <Button variant="outline" onClick={() => setAction(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            {item.status !== 'APPROVED' && (
              <Button disabled={disabled} onClick={() => setAction('APPROVE')}>
                Approve
              </Button>
            )}
            <Button disabled={disabled} variant="outline" onClick={() => setAction('REMOVE')}>
              Remove
            </Button>
          </div>
        ))}
    </article>
  );
}
