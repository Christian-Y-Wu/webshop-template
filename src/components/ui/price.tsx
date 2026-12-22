'use client';

import { useStore } from '@/components/providers/store-provider';
import { startingPrice } from '@/lib/data/products';
import type { Product } from '@/lib/types';
import { cn, formatMoney } from '@/lib/utils';

/** Renders a price (optionally with a struck-through compare-at) in the
 *  shopper's chosen currency. */
export function Price({
  amount,
  compareAt,
  from = false,
  className,
  size = 'base',
}: {
  amount: number;
  compareAt?: number | null;
  /** Put "From" in front: other sizes cost more. */
  from?: boolean;
  className?: string;
  size?: 'sm' | 'base' | 'lg';
}) {
  const { currency, t } = useStore();
  const onSale = compareAt && compareAt > amount;
  const sizes = {
    sm: 'text-sm',
    base: 'text-[15px]',
    lg: 'text-xl',
  } as const;

  return (
    <span className={cn('inline-flex items-baseline gap-2', sizes[size], className)}>
      <span className={cn('font-medium', onSale ? 'text-sale' : 'text-ink')}>
        {from && <span className="mr-1 font-normal text-ink-muted">{t('common.from')}</span>}
        {formatMoney(amount, currency)}
      </span>
      {onSale && (
        <span className="text-ink-muted line-through decoration-1">
          {formatMoney(compareAt!, currency)}
        </span>
      )}
    </span>
  );
}

/** What a product costs, before a size is chosen. */
export function ProductPrice({
  product,
  size,
  className,
}: {
  product: Product;
  size?: 'sm' | 'base' | 'lg';
  className?: string;
}) {
  const { price, varies } = startingPrice(product);
  return (
    <Price
      amount={price}
      from={varies}
      compareAt={varies ? null : product.compareAtPrice}
      size={size}
      className={className}
    />
  );
}
