'use client';

import { useStore } from '@/components/providers/store-provider';
import { cn, formatMoney } from '@/lib/utils';

/** Renders a price (optionally with a struck-through compare-at) in the
 *  shopper's chosen currency. */
export function Price({
  amount,
  compareAt,
  className,
  size = 'base',
  from = false,
}: {
  amount: number;
  compareAt?: number | null;
  className?: string;
  size?: 'sm' | 'base' | 'lg';
  /** Prefix with "From" when sizes are priced differently. */
  from?: boolean;
}) {
  const { currency } = useStore();
  const onSale = compareAt && compareAt > amount;
  const sizes = {
    sm: 'text-sm',
    base: 'text-[15px]',
    lg: 'text-xl',
  } as const;

  return (
    <span className={cn('inline-flex items-baseline gap-2 text-ink', sizes[size], className)}>
      <span className={cn('font-medium', onSale && 'text-sale')}>
        {from && 'From '}
        {formatMoney(amount, currency)}
      </span>
      {onSale && (
        <span className="text-ink-muted line-through decoration-1 opacity-70">
          {formatMoney(compareAt!, currency)}
        </span>
      )}
    </span>
  );
}
