'use client';

import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { CheckCircle2, Clock, HelpCircle, XCircle } from 'lucide-react';
import { clearCheckoutDraft } from '@/components/cart/checkout-page';
import { useStore } from '@/components/providers/store-provider';
import { siteConfig } from '@/config/site';
import { analytics } from '@/lib/analytics';
import { completeParkedOrder } from '@/lib/order-history';
import type { TranslationKey } from '@/lib/i18n/dictionaries';
import type { PaymentState } from '@/lib/payments/types';
import { baseCurrency, cn, formatMoney } from '@/lib/utils';

const LOOK: Record<PaymentState, { title: TranslationKey; body: TranslationKey; icon: typeof CheckCircle2; tone: string }> = {
  paid: { title: 'order.paid', body: 'order.paidBody', icon: CheckCircle2, tone: 'bg-success/10 text-success' },
  pending: { title: 'order.pending', body: 'order.pendingBody', icon: Clock, tone: 'bg-accent-soft text-accent' },
  open: { title: 'order.open', body: 'order.openBody', icon: XCircle, tone: 'bg-surface-muted text-ink-soft' },
  failed: { title: 'order.open', body: 'checkout.failed', icon: XCircle, tone: 'bg-sale/10 text-sale' },
  unknown: { title: 'order.unknown', body: 'order.unknownBody', icon: HelpCircle, tone: 'bg-surface-muted text-ink-soft' },
};

/**
 * What happened to the payment, as told by the provider (the server asked).
 * The cart is emptied only when there is money, or money on its way: opening
 * this address by hand, or coming back from a declined card, keeps it.
 */
export function OrderResult({
  state,
  id,
  reference,
  total,
  email,
}: {
  state: PaymentState;
  /** The provider's payment id — the key that stops a refresh counting twice. */
  id?: string;
  reference?: string;
  total?: number;
  /** Already masked: j•••@example.com */
  email?: string;
}) {
  const { hydrated, clearCart, t } = useStore();
  const done = state === 'paid' || state === 'pending';
  const handled = useRef(false);

  useEffect(() => {
    // Not before the stored cart has been read back, or it returns right after
    // being cleared.
    if (!hydrated || handled.current || !done) return;
    handled.current = true;
    const known = reference ?? id;
    if (known) completeParkedOrder(known, total, state === 'paid');
    clearCart();
    clearCheckoutDraft();
    const key = `aura:purchase:${id ?? reference ?? ''}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, '1');
    } catch {
      // Private mode: at worst a reload is counted once more.
    }
    if (id) analytics.purchase(id, total);
  }, [hydrated, done, state, clearCart, id, reference, total]);

  const { title, body, icon: Icon, tone } = LOOK[state];

  return (
    <div className="container-page py-24 text-center">
      <div className={cn('mx-auto grid h-16 w-16 place-items-center rounded-full', tone)}>
        <Icon size={32} aria-hidden />
      </div>
      <h1 className="mt-6 font-serif text-3xl">{t(title)}</h1>
      <p className="mx-auto mt-3 max-w-md text-ink-soft">{t(body, { email: siteConfig.email })}</p>
      {done && email && <p className="mt-2 text-ink-soft">{t('order.receipt', { email })}</p>}
      {done && total != null && <p className="mt-6 font-serif text-2xl">{formatMoney(total, baseCurrency)}</p>}
      {reference && state !== 'unknown' && (
        <p className="mt-2 text-sm text-ink-muted">
          {t('order.reference')}: <span className="font-medium text-ink">{reference}</span>
        </p>
      )}
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {!done && (
          <Link href="/checkout" className="btn-primary">{t('order.tryAgain')}</Link>
        )}
        <Link href="/collections/all" className={done ? 'btn-primary' : 'btn-outline'}>{t('cart.continue')}</Link>
      </div>
    </div>
  );
}
