'use client';

import { useState } from 'react';
import { Check, Loader2, Star } from 'lucide-react';
import { HoneypotField } from '@/components/ui/honeypot';
import { useFormPost } from '@/lib/use-form-post';
import { cn } from '@/lib/utils';

/** Write a review. It goes to the shop to approve — see /api/reviews. */
export function ReviewForm({ productId, onCancel }: { productId: string; onCancel: () => void }) {
  const [rating, setRating] = useState(0);
  const [author, setAuthor] = useState('');
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [noStars, setNoStars] = useState(false);
  const { status, error, submit } = useFormPost('/api/reviews');

  if (status === 'done') {
    return (
      <p role="status" className="flex items-start gap-2 text-sm text-ink">
        <Check size={16} className="mt-0.5 shrink-0 text-success" /> Thank you! We read every review before it goes up.
      </p>
    );
  }

  return (
    <form
      className="relative space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!rating) return setNoStars(true);
        if (status !== 'sending') void submit({ productId, rating, author, email, title, body }, honeypot);
      }}
    >
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-ink">Your rating</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer rounded p-0.5 focus-within:ring-2 focus-within:ring-ink">
              <input
                type="radio"
                name="rating"
                value={n}
                checked={rating === n}
                onChange={() => {
                  setRating(n);
                  setNoStars(false);
                }}
                className="sr-only"
              />
              <span className="sr-only">{n} out of 5</span>
              <Star size={24} aria-hidden className={cn(n <= rating ? 'fill-highlight text-highlight' : 'text-ink-muted')} />
            </label>
          ))}
        </div>
        {noStars && (
          <p role="alert" className="mt-1 text-xs text-sale">
            Pick a number of stars.
          </p>
        )}
      </fieldset>
      <input required maxLength={60} autoComplete="given-name" aria-label="Your name" placeholder="Your name (shown)" className="input" value={author} onChange={(e) => setAuthor(e.target.value)} />
      <input required type="email" autoComplete="email" aria-label="Email address" placeholder="Email (never shown)" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
      <input required maxLength={100} aria-label="Headline" placeholder="Headline" className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea required rows={4} maxLength={2000} aria-label="Your review" placeholder="What did you think?" className="input resize-y" value={body} onChange={(e) => setBody(e.target.value)} />
      <HoneypotField value={honeypot} onChange={setHoneypot} />
      {status === 'error' && (
        <p role="alert" className="text-xs text-sale">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={status === 'sending'} className="btn-primary flex-1 py-2.5 text-sm">
          {status === 'sending' && <Loader2 size={15} className="animate-spin" />} Send review
        </button>
        <button type="button" onClick={onCancel} className="btn-ghost px-4 py-2.5 text-sm">
          Cancel
        </button>
      </div>
    </form>
  );
}
