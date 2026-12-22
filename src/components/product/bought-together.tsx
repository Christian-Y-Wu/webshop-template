'use client';

import { useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { MediaImage } from '@/components/ui/media-image';
import { Price } from '@/components/ui/price';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { priceFor } from '@/lib/data/products';
import { formatMoney } from '@/lib/utils';
import type { Product } from '@/lib/types';

export function BoughtTogether({ product, items }: { product: Product; items: Product[] }) {
  // Something sold out can't be part of a bundle one button buys.
  const bundle = [product, ...items].filter((p) => p.stock > 0).slice(0, 3);
  const { addLine, currency, t } = useStore();
  const { openOverlay } = useUI();
  const [selected, setSelected] = useState<Record<string, boolean>>(
    Object.fromEntries(bundle.map((p) => [p.id, true])),
  );
  // Asked for, never assumed: guessing a size is how a bundle gets returned.
  const [sizes, setSizes] = useState<Record<string, string>>(
    Object.fromEntries(bundle.flatMap((p) => (p.sizes?.length === 1 ? [[p.id, p.sizes[0]]] : []))),
  );
  const [showMissing, setShowMissing] = useState(false);

  const chosen = bundle.filter((p) => selected[p.id]);
  const missing = chosen.filter((p) => p.sizes?.length && !sizes[p.id]);
  const total = chosen.reduce((sum, p) => sum + priceFor(p, sizes[p.id]), 0);

  function addAll() {
    if (missing.length > 0) return setShowMissing(true);
    chosen.forEach((p) => addLine({ product: p, size: sizes[p.id] }));
    openOverlay('cart');
  }

  if (items.length === 0 || product.stock <= 0 || bundle.length < 2) return null;

  return (
    <section>
      <h2 className="font-serif text-2xl">{t('product.boughtTogether')}</h2>
      <div className="mt-6 flex flex-col gap-6 rounded-card border border-line bg-surface p-6">
        {/* Visual bundle */}
        <div className="flex items-center gap-2">
          {bundle.map((p, i) => (
            <div key={p.id} className="flex min-w-0 items-center gap-2">
              <div className="relative aspect-[4/5] w-24 max-w-full overflow-hidden rounded-xl sm:w-28">
                <MediaImage
                  seed={p.images[0].seed}
                  src={p.images[0].src}
                  alt={p.images[0].alt}
                  monogram={false}
                  sizes="112px"
                />
              </div>
              {i < bundle.length - 1 && <Plus size={18} className="shrink-0 text-ink-muted" aria-hidden />}
            </div>
          ))}
        </div>

        {/* Checklist + total */}
        <div>
          <ul className="space-y-3">
            {bundle.map((p, i) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <label className="flex min-w-[200px] flex-1 cursor-pointer items-start gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    checked={selected[p.id] ?? false}
                    onChange={(e) => setSelected((s) => ({ ...s, [p.id]: e.target.checked }))}
                    className="mt-0.5 h-4 w-4 accent-[rgb(var(--color-accent))]"
                  />
                  <span className="flex-1">
                    <span className="text-ink">
                      {i === 0 && `${t('product.thisItem')}: `}
                      {p.title}
                    </span>{' '}
                    <Price
                      amount={priceFor(p, sizes[p.id])}
                      compareAt={p.sizePrices ? null : p.compareAtPrice}
                      size="sm"
                      className="ml-1"
                    />
                  </span>
                </label>
                {p.sizes && p.sizes.length > 1 && selected[p.id] && (
                  <select
                    value={sizes[p.id] ?? ''}
                    onChange={(e) => setSizes((s) => ({ ...s, [p.id]: e.target.value }))}
                    aria-label={t('product.sizeFor', { title: p.title })}
                    aria-invalid={showMissing && !sizes[p.id]}
                    className="rounded-lg border border-line bg-canvas px-3 py-2 text-base text-ink aria-[invalid=true]:border-sale sm:text-sm"
                  >
                    <option value="" disabled>
                      {t('product.size')}
                    </option>
                    {p.sizes.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
            <span className="text-sm text-ink-soft">{t('product.totalFor', { n: chosen.length })}</span>
            <span className="font-serif text-xl">{formatMoney(total, currency)}</span>
          </div>
          {showMissing && missing.length > 0 && (
            <p role="alert" className="mt-2 text-sm text-sale">
              {t('product.chooseSize')}: {missing.map((p) => p.title).join(', ')}
            </p>
          )}
          <button type="button" onClick={addAll} disabled={chosen.length === 0} className="btn-primary mt-3 w-full">
            <Check size={16} aria-hidden /> {t('product.addAll', { n: chosen.length })}
          </button>
        </div>
      </div>
    </section>
  );
}
