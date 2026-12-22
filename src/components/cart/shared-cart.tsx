'use client';

import { useMemo, useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { MediaImage } from '@/components/ui/media-image';
import { decodeCart, linkedTotal } from '@/lib/cart-link';
import { formatMoney } from '@/lib/utils';

/**
 * A cart that arrived in a link (/cart?items=…). It is shown, never slipped
 * into the visitor's own cart: a link can come from anyone.
 */
export function SharedCart({ items: param, onDone }: { items: string; onDone: () => void }) {
  const { addLine, currency, t } = useStore();
  const items = useMemo(() => decodeCart(param), [param]);
  const [gone, setGone] = useState(false);
  if (gone || items.length === 0) return null;

  const close = () => {
    setGone(true);
    onDone();
  };

  return (
    <section className="mb-8 rounded-card border border-accent/40 bg-accent-soft/40 p-5" aria-labelledby="shared-cart">
      <h2 id="shared-cart" className="flex items-center gap-2 font-serif text-xl">
        <ShoppingBag size={18} className="text-accent" aria-hidden /> {t('cart.fromLink')}
      </h2>
      <p className="mt-1 text-sm text-ink-soft">
        {t('cart.fromLinkBody', {
          n: items.reduce((sum, i) => sum + i.quantity, 0),
          amount: formatMoney(linkedTotal(items), currency),
        })}
      </p>
      <ul className="mt-4 flex flex-wrap gap-3">
        {items.map(({ product, color, size, quantity }) => (
          <li key={[product.id, color, size].join()} className="flex items-center gap-3 rounded-xl bg-canvas p-2 pr-4">
            <span className="relative h-14 w-12 shrink-0 overflow-hidden rounded-lg">
              <MediaImage
                seed={product.images[0].seed}
                src={product.images[0].src}
                alt=""
                monogram={false}
                sizes="48px"
              />
            </span>
            <span className="text-sm">
              <span className="block font-medium text-ink">
                {quantity > 1 && `${quantity} × `}
                {product.title}
              </span>
              <span className="text-xs text-ink-muted">{[color, size].filter(Boolean).join(' · ')}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => {
            items.forEach((item) => addLine(item));
            close();
          }}
          className="btn-primary"
        >
          {t('cart.addAll')}
        </button>
        <button type="button" onClick={close} className="btn-ghost">
          {t('cart.noThanks')}
        </button>
      </div>
    </section>
  );
}
