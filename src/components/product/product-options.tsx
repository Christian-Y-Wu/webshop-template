'use client';

import { useStore } from '@/components/providers/store-provider';
import type { ColorOption } from '@/lib/types';
import { cn } from '@/lib/utils';

/** Colour swatches and size buttons, shared by the product page and quick view. */
export function ColorPicker({
  colors,
  value,
  onChange,
}: {
  colors: ColorOption[];
  value?: string;
  onChange: (name: string) => void;
}) {
  const { t } = useStore();
  return (
    <div role="group" aria-label={t('product.color')}>
      <p className="mb-2.5 text-sm font-medium text-ink">
        {t('product.color')}: <span className="text-ink-soft">{value}</span>
      </p>
      <div className="flex flex-wrap gap-2.5">
        {colors.map((c) => (
          <button
            key={c.name}
            type="button"
            onClick={() => onChange(c.name)}
            aria-label={c.name}
            aria-pressed={value === c.name}
            title={c.name}
            className={cn(
              'h-9 w-9 rounded-full ring-1 ring-inset ring-black/10 transition-transform hover:scale-110',
              value === c.name && 'ring-2 ring-ink ring-offset-2 ring-offset-canvas',
            )}
            style={{ background: c.hex }}
          />
        ))}
      </div>
    </div>
  );
}

export function SizePicker({
  sizes,
  value,
  onChange,
  error = false,
  action,
}: {
  sizes: string[];
  value?: string;
  onChange: (size: string) => void;
  error?: boolean;
  /** Something to the right of the label, e.g. the size guide. */
  action?: React.ReactNode;
}) {
  const { t } = useStore();
  return (
    <div role="group" aria-label={t('product.size')}>
      <div className="mb-2.5 flex items-center justify-between">
        <p className={cn('text-sm font-medium', error ? 'text-sale' : 'text-ink')} role={error ? 'alert' : undefined}>
          {t(error ? 'product.chooseSize' : 'product.size')}
        </p>
        {action}
      </div>
      <div className="flex flex-wrap gap-2">
        {sizes.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onChange(s)}
            aria-pressed={value === s}
            className={cn(
              'min-w-[52px] rounded-xl border px-4 py-3 text-sm transition-all',
              value === s ? 'border-ink bg-ink text-canvas' : 'border-line text-ink-soft hover:border-ink',
              error && 'border-sale/40',
            )}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}
