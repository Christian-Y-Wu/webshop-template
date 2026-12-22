'use client';

import { Plus, Trash2 } from 'lucide-react';
import type { ProductReview } from '@/lib/types';
import { NumberInput, TextArea, TextInput } from '@/components/admin/ui';

/** Reviews from real customers. They arrive in your inbox from "Write a review". */
export function ReviewEditor({ value, onChange }: { value: ProductReview[]; onChange: (value: ProductReview[]) => void }) {
  const set = (i: number, change: Partial<ProductReview>) =>
    onChange(value.map((r, j) => (j === i ? { ...r, ...change } : r)));

  return (
    <div>
      <p className="mb-1 text-sm font-medium text-ink">Reviews</p>
      <p className="mb-3 text-xs text-ink-muted">
        Paste in reviews customers have sent you, good and bad. The product’s stars are worked out from them. Made-up or
        cherry-picked reviews are illegal in the EU and UK.
      </p>
      <div className="space-y-3">
        {value.map((review, i) => (
          <div key={i} className="space-y-2 rounded-xl border border-line p-3">
            <div className="grid grid-cols-[1fr_80px_150px_auto] gap-2">
              <TextInput
                value={review.author}
                aria-label="Name"
                placeholder="Name, e.g. Maria K."
                onChange={(e) => set(i, { author: e.target.value })}
              />
              <NumberInput
                min={1}
                max={5}
                aria-label="Stars"
                value={review.rating}
                onChange={(v) => set(i, { rating: v === '' ? 5 : v })}
              />
              <TextInput type="date" aria-label="Date" value={review.date} onChange={(e) => set(i, { date: e.target.value })} />
              <button
                type="button"
                aria-label={`Remove review by ${review.author || 'unnamed'}`}
                className="btn-ghost px-2.5 text-ink-muted hover:text-sale"
                onClick={() => onChange(value.filter((_, j) => j !== i))}
              >
                <Trash2 size={15} />
              </button>
            </div>
            <TextInput
              value={review.title}
              aria-label="Headline"
              placeholder="Headline (optional)"
              onChange={(e) => set(i, { title: e.target.value })}
            />
            <TextArea
              rows={2}
              value={review.body}
              aria-label="Review"
              placeholder="What they wrote"
              onChange={(e) => set(i, { body: e.target.value })}
            />
            <label className="flex items-center gap-2 text-sm text-ink-soft">
              <input
                type="checkbox"
                checked={review.verified}
                onChange={(e) => set(i, { verified: e.target.checked })}
                className="h-4 w-4 accent-[rgb(var(--color-accent))]"
              />
              I checked the order: this person bought it
            </label>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="btn-ghost mt-2 text-sm"
        onClick={() =>
          onChange([
            ...value,
            { author: '', rating: 5, title: '', body: '', date: new Date().toISOString().slice(0, 10), verified: false },
          ])
        }
      >
        <Plus size={15} /> Add review
      </button>
    </div>
  );
}
