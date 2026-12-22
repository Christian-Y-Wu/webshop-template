'use client';

import { useId, useState } from 'react';
import { CheckCircle2, Loader2, Printer } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { HoneypotField } from '@/components/ui/honeypot';
import { siteConfig } from '@/config/site';
import { HONEYPOT_FIELD, isValidEmail } from '@/lib/form-submission';
import { cn } from '@/lib/utils';

interface Receipt {
  receivedAt: string;
  mailed: boolean;
}

/**
 * "Withdraw from contract here". What the law asks of it, and nothing more:
 * who, which order, where to send the receipt, one button that says what it
 * does — no login, no reason, no "are you sure".
 */
export function WithdrawalForm() {
  const { locale, t } = useStore();
  const id = useId();
  const [form, setForm] = useState({ name: '', email: '', reference: '', items: '' });
  const [honeypot, setHoneypot] = useState('');
  const [tried, setTried] = useState(false);
  const [status, setStatus] = useState<'idle' | 'sending' | 'error'>('idle');
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const bad = {
    name: tried && !form.name.trim(),
    reference: tried && !form.reference.trim(),
    email: tried && !isValidEmail(form.email.trim()),
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setTried(true);
    if (status === 'sending') return;
    if (!form.name.trim() || !form.reference.trim() || !isValidEmail(form.email.trim())) return;
    setStatus('sending');
    try {
      const res = await fetch('/api/withdrawal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, email: form.email.trim(), locale, [HONEYPOT_FIELD]: honeypot }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) return setStatus('error');
      setReceipt({ receivedAt: data.receivedAt, mailed: Boolean(data.receipt) });
      window.scrollTo({ top: 0 });
    } catch {
      setStatus('error');
    }
  }

  if (receipt) {
    const time = new Date(receipt.receivedAt).toLocaleString(locale, { dateStyle: 'long', timeStyle: 'short' });
    return (
      <div role="status" className="rounded-card border border-line bg-surface p-6">
        <h2 className="flex items-center gap-2.5 font-serif text-2xl">
          <CheckCircle2 size={22} className="shrink-0 text-success" aria-hidden /> {t('withdraw.done')}
        </h2>
        <p className="mt-3 text-ink-soft">{t('withdraw.doneBody', { time })}</p>
        <dl className="mt-5 space-y-2 border-t border-line pt-5 text-sm">
          <Line label={t('withdraw.reference')} value={form.reference} />
          <Line label={t('form.name')} value={form.name} />
          <Line label={t('checkout.email')} value={form.email} />
          {form.items && <Line label={t('withdraw.items')} value={form.items} />}
        </dl>
        <p className="mt-5 text-sm text-ink-muted">
          {t(receipt.mailed ? 'withdraw.receiptSent' : 'withdraw.print', { email: form.email })}
        </p>
        {!receipt.mailed && (
          <button type="button" onClick={() => window.print()} className="btn-outline mt-4">
            <Printer size={16} aria-hidden /> {t('withdraw.print')}
          </button>
        )}
      </div>
    );
  }

  const field = (key: keyof typeof form, label: string, hint?: string, input: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
    const invalid = key !== 'items' && bad[key];
    const describedBy = [hint && `${id}-${key}-hint`, invalid && `${id}-${key}-error`].filter(Boolean).join(' ');
    return (
      <div>
        <label htmlFor={`${id}-${key}`} className="mb-1.5 block text-sm font-medium text-ink">{label}</label>
        <input
          id={`${id}-${key}`}
          value={form[key]}
          onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
          aria-invalid={Boolean(invalid)}
          aria-describedby={describedBy || undefined}
          className={cn('input text-base sm:text-sm', invalid && 'border-sale')}
          {...input}
        />
        {hint && <p id={`${id}-${key}-hint`} className="mt-1.5 text-xs text-ink-muted">{hint}</p>}
        {invalid && (
          <p id={`${id}-${key}-error`} className="mt-1 text-xs text-sale">
            {t(key === 'email' && form.email ? 'checkout.badEmail' : 'checkout.required')}
          </p>
        )}
      </div>
    );
  };

  return (
    <div>
      <p className="text-lg text-ink-soft">{t('withdraw.intro')}</p>
      <form onSubmit={submit} noValidate className="relative mt-8 space-y-5">
        {field('name', t('checkout.name'), undefined, { autoComplete: 'name', maxLength: 100 })}
        {field('reference', t('withdraw.reference'), t('withdraw.referenceHint'), { maxLength: 60 })}
        {field('email', t('checkout.email'), t('withdraw.emailHint'), { type: 'email', autoComplete: 'email', maxLength: 200 })}
        {field('items', t('withdraw.items'), undefined, { maxLength: 600 })}
        <HoneypotField value={honeypot} onChange={setHoneypot} />
        {status === 'error' && (
          <p role="alert" className="text-sm text-sale">{t('form.failed', { email: siteConfig.email })}</p>
        )}
        <button type="submit" disabled={status === 'sending'} className="btn-primary w-full sm:w-auto">
          {status === 'sending' && <Loader2 size={16} className="animate-spin" aria-hidden />}
          {t('withdraw.confirm')}
        </button>
      </form>
    </div>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-6">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="break-words font-medium text-ink">{value}</dd>
    </div>
  );
}

export function WithdrawalHeading() {
  const { t } = useStore();
  return <h1 className="mb-6 text-display">{t('withdraw.link')}</h1>;
}
