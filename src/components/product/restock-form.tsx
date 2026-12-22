'use client';

import { useId, useState } from 'react';
import { Bell, Check, Loader2 } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { HoneypotField } from '@/components/ui/honeypot';
import { siteConfig } from '@/config/site';
import { HONEYPOT_FIELD } from '@/lib/form-submission';
import type { Product } from '@/lib/types';

/** "Email me when it's back" — on sold-out products. */
export function RestockForm({ product, color, size }: { product: Product; color?: string; size?: string }) {
  const { t } = useStore();
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'done' | 'error' | 'bad_email'>('idle');
  const id = useId();
  if (!siteConfig.features.backInStock) return null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (status === 'sending') return;
    setStatus('sending');
    try {
      const res = await fetch('/api/restock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, productId: product.id, color, size, [HONEYPOT_FIELD]: honeypot }),
      });
      const data = await res.json().catch(() => ({}));
      setStatus(res.ok ? 'done' : data.error === 'invalid_email' ? 'bad_email' : 'error');
    } catch {
      setStatus('error');
    }
  }

  return (
    <div className="rounded-card border border-line bg-surface p-5">
      <p className="flex items-center gap-2 font-medium text-ink">
        <Bell size={17} className="text-accent" aria-hidden /> {t('restock.title')}
      </p>
      <p className="mt-1 text-sm text-ink-muted">{t('restock.body')}</p>
      {status === 'done' ? (
        <p role="status" className="mt-4 flex items-center gap-2 text-sm text-success">
          <Check size={16} aria-hidden /> {t('restock.done')}
        </p>
      ) : (
        <form onSubmit={submit} className="relative mt-4 flex flex-wrap gap-2" noValidate>
          <label htmlFor={id} className="sr-only">{t('checkout.email')}</label>
          <input
            id={id}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              if (status !== 'idle') setStatus('idle');
            }}
            placeholder={t('checkout.email')}
            className="input min-w-[200px] flex-1 text-base sm:text-sm"
          />
          <HoneypotField value={honeypot} onChange={setHoneypot} />
          <button type="submit" disabled={status === 'sending'} className="btn-primary px-6">
            {status === 'sending' && <Loader2 size={15} className="animate-spin" aria-hidden />}
            {t('restock.button')}
          </button>
          {(status === 'error' || status === 'bad_email') && (
            <p role="alert" className="w-full text-xs text-sale">
              {t(status === 'bad_email' ? 'checkout.badEmail' : 'form.failed', { email: siteConfig.email })}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
