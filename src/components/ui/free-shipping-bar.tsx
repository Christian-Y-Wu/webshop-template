'use client';

import { Truck, Check } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { quoteShipping } from '@/lib/shipping';
import { formatMoney, clamp } from '@/lib/utils';

export function FreeShippingBar({ subtotal }: { subtotal: number }) {
  const { currency, lines, t } = useStore();
  // From the same quote checkout uses, so a store with shipping zones promises
  // its home market's threshold — and nothing at all when there is none.
  const threshold = quoteShipping(subtotal).freeOver;
  if (!threshold || (lines.length > 0 && lines.every((l) => l.digital))) return null;

  const remaining = Math.max(0, threshold - subtotal);
  const pct = clamp((subtotal / threshold) * 100, 6, 100);
  const unlocked = remaining <= 0;

  return (
    <div>
      <p className="flex items-center gap-2 text-sm text-ink-soft">
        {unlocked ? (
          <>
            <Check size={16} className="text-success" aria-hidden />
            <span className="font-medium text-ink">{t('cart.freeShipping')}</span>
          </>
        ) : (
          <>
            <Truck size={16} className="text-accent" aria-hidden />
            <span>
              <strong className="font-semibold text-ink">{formatMoney(remaining, currency)}</strong>{' '}
              {t('cart.freeShippingAway')}
            </span>
          </>
        )}
      </p>
      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
        <div
          className="h-full rounded-full bg-accent transition-all duration-700 ease-premium"
          style={{ width: `${pct}%`, background: unlocked ? 'rgb(var(--color-success))' : undefined }}
        />
      </div>
    </div>
  );
}
