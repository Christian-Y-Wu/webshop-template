'use client';

import { useState } from 'react';
import { BellRing, Check, Loader2 } from 'lucide-react';
import { HoneypotField } from '@/components/ui/honeypot';
import { useFormPost } from '@/lib/use-form-post';

/** Shown instead of a dead "Sold out" button. Features → Back-in-stock alerts. */
export function BackInStock({ productId, variant }: { productId: string; variant?: string }) {
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const { status, error, submit } = useFormPost('/api/restock');

  if (status === 'done') {
    return (
      <p role="status" className="flex items-center gap-2 rounded-xl bg-success/10 px-4 py-3 text-sm text-ink">
        <Check size={16} className="shrink-0 text-success" /> Got it. We’ll email {email} when it’s back.
      </p>
    );
  }

  return (
    <form
      className="relative rounded-card border border-line bg-surface p-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (status !== 'sending') void submit({ productId, variant, email }, honeypot);
      }}
    >
      <p className="flex items-center gap-2 text-sm font-medium text-ink">
        <BellRing size={16} className="text-accent" /> Want it when it’s back?
      </p>
      <p className="mt-1 text-xs text-ink-muted">One email when it returns{variant ? ` (${variant})` : ''}, nothing else.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          required
          autoComplete="email"
          aria-label="Email address"
          placeholder="Your email"
          className="input flex-1"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button type="submit" disabled={status === 'sending'} className="btn-primary px-6">
          {status === 'sending' && <Loader2 size={15} className="animate-spin" />} Notify me
        </button>
      </div>
      <HoneypotField value={honeypot} onChange={setHoneypot} />
      {status === 'error' && (
        <p role="alert" className="mt-2 text-xs text-sale">
          {error}
        </p>
      )}
    </form>
  );
}
