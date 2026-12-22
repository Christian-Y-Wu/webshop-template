'use client';

import { Minus, Plus } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { cn } from '@/lib/utils';

/** − 2 + , stopping at what the store actually has. */
export function QuantityStepper({
  value,
  max,
  min = 1,
  onChange,
  className,
}: {
  value: number;
  max: number;
  /** 0 in the cart (one below 1 removes the line), 1 on the product page. */
  min?: number;
  onChange: (quantity: number) => void;
  className?: string;
}) {
  const { t } = useStore();
  const full = value >= max;
  const button =
    'grid h-9 w-9 place-items-center text-ink-soft hover:text-ink disabled:cursor-not-allowed disabled:opacity-35';

  return (
    <div className={cn('inline-flex items-center rounded-pill border border-line', className)}>
      <button
        type="button"
        onClick={() => onChange(value - 1)}
        disabled={value <= min}
        className={button}
        aria-label={t('cart.decrease')}
      >
        <Minus size={14} />
      </button>
      <span className="w-8 text-center text-sm tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        onClick={() => onChange(value + 1)}
        disabled={full}
        className={button}
        aria-label={full ? t('cart.thatsAll') : t('cart.increase')}
        title={full ? t('cart.thatsAll') : undefined}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}
