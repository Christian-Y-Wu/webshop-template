'use client';

import { Gift } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { siteConfig, type CurrencyConfig } from '@/config/site';
import { formatMoney } from '@/lib/utils';

/** Wraps every physical item in the cart; the fee is per line. */
export function GiftWrapToggle({ currency }: { currency: CurrencyConfig }) {
  const { lines, toggleGiftWrap, t } = useStore();
  const wrappable = lines.filter((l) => !l.digital);
  if (!siteConfig.features.giftWrap || wrappable.length === 0) return null;

  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface p-3">
      <input
        type="checkbox"
        checked={wrappable.every((l) => l.giftWrap)}
        onChange={(e) => wrappable.forEach((l) => toggleGiftWrap(l.id, e.target.checked))}
        className="h-4 w-4 accent-[rgb(var(--color-accent))]"
      />
      <Gift size={17} className="text-accent" aria-hidden />
      <span className="flex-1 text-sm text-ink-soft">{t('cart.giftWrap')}</span>
      <span className="text-sm font-medium">
        {formatMoney(siteConfig.giftWrapPrice * wrappable.length, currency)}
      </span>
    </label>
  );
}
