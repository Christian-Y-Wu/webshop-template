'use client';

import { useStore } from '@/components/providers/store-provider';
import type { CurrencyConfig } from '@/config/site';
import type { OrderTotals } from '@/lib/order-totals';
import { cn, formatMoney } from '@/lib/utils';

/**
 * Subtotal, wrapping, discount, shipping, tax and total — the same rows in the
 * cart and at checkout. `estimate` is for the cart of a store with shipping
 * zones, where the price depends on a country nobody has chosen yet.
 */
export function SummaryRows({
  totals,
  currency,
  estimate = false,
  className,
}: {
  totals: OrderTotals;
  currency: CurrencyConfig;
  estimate?: boolean;
  className?: string;
}) {
  const { t } = useStore();
  const money = (amount: number) => formatMoney(amount, currency);
  const total = estimate ? totals.total - totals.shipping : totals.total;

  return (
    <div className={className}>
      <dl className="space-y-3 text-sm">
        <Row label={t('cart.subtotal')} value={money(totals.items)} />
        {totals.giftWrap > 0 && <Row label={t('cart.giftWrapping')} value={money(totals.giftWrap)} />}
        {totals.discountAmount > 0 && (
          <Row
            label={totals.discountDescription || totals.discountCode || ''}
            value={`−${money(totals.discountAmount)}`}
            className="text-success"
          />
        )}
        <Row
          label={t('cart.shipping')}
          value={
            totals.shipping === 0
              ? t('cart.free')
              : estimate
                ? t('cart.shippingFrom', { amount: money(totals.shipping) })
                : money(totals.shipping)
          }
        />
        {!totals.taxIncluded && totals.tax > 0 && <Row label={t('cart.tax')} value={money(totals.tax)} />}
      </dl>
      <div className="mt-5 border-t border-line pt-5">
        <div className="flex items-center justify-between">
          <span className="font-medium">{t('cart.total')}</span>
          <span className="font-serif text-2xl tabular-nums">{money(total)}</span>
        </div>
        {totals.taxIncluded && totals.tax > 0 && !estimate && (
          <p className="mt-1 text-right text-xs text-ink-muted">
            {t('cart.taxIncluded', { amount: money(totals.tax) })}
          </p>
        )}
        {estimate && (
          <p className="mt-1 text-right text-xs text-ink-muted">
            {t(totals.taxIncluded ? 'cart.atCheckoutIncluded' : 'cart.atCheckout')}
          </p>
        )}
      </div>
    </div>
  );
}

function Row({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={cn('flex justify-between gap-4', className)}>
      <dt className={className ? undefined : 'text-ink-soft'}>{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}
