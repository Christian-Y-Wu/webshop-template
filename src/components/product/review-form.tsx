'use client';

import { useId, useState } from 'react';
import { Check, Loader2, PenLine, Star } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { HoneypotField } from '@/components/ui/honeypot';
import { siteConfig } from '@/config/site';
import { HONEYPOT_FIELD, isValidEmail } from '@/lib/form-submission';
import type { Product } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * "Write a review". It goes to the store's inbox, not onto the page: the owner
 * checks the purchase and adds it under Products → Reviews. A shop that shows
 * reviews has to be able to say how it knows they are real.
 */
export function ReviewForm({ product }: { product: Product }) {
  const { t } = useStore();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [form, setForm] = useState({ name: '', email: '', order: '', body: '' });
  const [honeypot, setHoneypot] = useState('');
  const [tried, setTried] = useState(false);
  const [status, setStatus] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const problems = {
    rating: rating === 0,
    name: !form.name.trim(),
    email: !isValidEmail(form.email.trim()),
    body: !form.body.trim(),
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (status === 'sending' || Object.values(problems).some(Boolean)) return;
    setStatus('sending');
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.name,
          email: form.email.trim(),
          subject: `Review: ${product.title} (${rating}/5)`,
          message: `Rating: ${rating}/5\nOrder: ${form.order.trim() || 'not given'}\n\n${form.body}`,
          [HONEYPOT_FIELD]: honeypot,
        }),
      });
      setStatus(res.ok ? 'done' : 'error');
    } catch {
      setStatus('error');
    }
  }

  if (status === 'done') {
    return (
      <p role="status" className="flex items-start gap-2 text-sm text-success">
        <Check size={16} className="mt-0.5 shrink-0" aria-hidden /> {t('reviews.sent')}
      </p>
    );
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="btn-outline w-full py-2.5 text-sm">
        <PenLine size={15} aria-hidden /> {t('reviews.write')}
      </button>
    );
  }

  const input = 'input text-base sm:text-sm';
  const bad = (key: keyof typeof problems) => tried && problems[key];

  return (
    <form onSubmit={submit} noValidate className="relative space-y-3">
      <fieldset>
        <legend className={cn('mb-1 text-xs', bad('rating') ? 'text-sale' : 'text-ink-muted')}>
          {t('reviews.rating')}
        </legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer rounded p-0.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent">
              <input
                type="radio"
                name={`${id}-rating`}
                value={n}
                checked={rating === n}
                onChange={() => setRating(n)}
                className="sr-only"
                aria-label={`${n}/5`}
              />
              <Star
                size={24}
                strokeWidth={1.5}
                aria-hidden
                className={n <= rating ? 'fill-highlight text-highlight' : 'text-highlight/50'}
              />
            </label>
          ))}
        </div>
      </fieldset>
      <Labelled id={`${id}-name`} label={t('form.name')} bad={bad('name')}>
        <input id={`${id}-name`} autoComplete="name" maxLength={100} value={form.name} onChange={set('name')} aria-invalid={bad('name')} className={input} />
      </Labelled>
      <Labelled id={`${id}-email`} label={t('checkout.email')} bad={bad('email')}>
        <input id={`${id}-email`} type="email" autoComplete="email" maxLength={200} value={form.email} onChange={set('email')} aria-invalid={bad('email')} className={input} />
      </Labelled>
      <Labelled id={`${id}-order`} label={t('reviews.order')}>
        <input id={`${id}-order`} maxLength={40} value={form.order} onChange={set('order')} className={input} />
      </Labelled>
      <Labelled id={`${id}-body`} label={t('reviews.text')} bad={bad('body')}>
        <textarea id={`${id}-body`} rows={4} maxLength={2000} value={form.body} onChange={set('body')} aria-invalid={bad('body')} className={input} />
      </Labelled>
      <HoneypotField value={honeypot} onChange={setHoneypot} />
      <p className="text-xs text-ink-muted">{t('reviews.writeBody')}</p>
      {status === 'error' && (
        <p role="alert" className="text-xs text-sale">{t('form.failed', { email: siteConfig.email })}</p>
      )}
      <button type="submit" disabled={status === 'sending'} className="btn-primary w-full py-2.5 text-sm">
        {status === 'sending' && <Loader2 size={15} className="animate-spin" aria-hidden />}
        {t('reviews.send')}
      </button>
    </form>
  );
}

function Labelled({ id, label, bad, children }: { id: string; label: string; bad?: boolean; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className={cn('mb-1 block text-xs', bad ? 'text-sale' : 'text-ink-muted')}>
        {label}
      </label>
      {children}
    </div>
  );
}
