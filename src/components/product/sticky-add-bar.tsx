'use client';

import { useEffect, useState } from 'react';
import { MediaImage } from '@/components/ui/media-image';
import { useAddToCart } from '@/components/product/use-add-to-cart';
import { ProductPrice } from '@/components/ui/price';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { siteConfig } from '@/config/site';
import { cn } from '@/lib/utils';
import type { Product } from '@/lib/types';

/** Sticky bottom add-to-cart bar that appears after scrolling past the hero
 *  buy box. Thumb-friendly on mobile, compact on desktop. Switched off under
 *  Features → Sticky add-to-cart. */
export function StickyAddBar({ product }: { product: Product }) {
  const { t } = useStore();
  const { openQuickView, setStickyBarVisible } = useUI();
  const addToCart = useAddToCart();
  const [visible, setVisible] = useState(false);
  const soldOut = product.stock <= 0;
  // Sold out: the product page asks for an email address instead.
  const enabled = siteConfig.features.stickyAddToCart && !soldOut;
  const needsOptions = Boolean(product.sizes?.length);

  useEffect(() => {
    if (!enabled) return;
    const onScroll = () => setVisible(window.scrollY > 640);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [enabled]);

  // Let floating marketing widgets (chat launcher, social-proof toast) know
  // to move out of the way while this bar occupies the bottom of the screen.
  useEffect(() => {
    setStickyBarVisible(visible);
    return () => setStickyBarVisible(false);
  }, [visible, setStickyBarVisible]);

  function handle() {
    if (needsOptions) {
      openQuickView(product);
      return;
    }
    addToCart({ product, color: product.colors?.[0]?.name });
  }

  if (!enabled) return null;

  return (
    <div
      aria-hidden={!visible}
      className={cn(
        'fixed inset-x-0 bottom-0 z-[var(--z-sticky)] border-t border-line bg-canvas/95 backdrop-blur-md transition-transform duration-300 ease-premium',
        visible ? 'translate-y-0' : 'translate-y-full',
      )}
    >
      <div className="container-page flex items-center justify-between gap-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="relative hidden h-12 w-11 shrink-0 overflow-hidden rounded-lg sm:block">
            <MediaImage
              seed={product.images[0].seed}
              src={product.images[0].src}
              alt=""
              monogram={false}
              sizes="44px"
            />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink">{product.title}</p>
            <ProductPrice product={product} size="sm" />
          </div>
        </div>
        <button type="button" onClick={handle} tabIndex={visible ? 0 : -1} className="btn-primary shrink-0 px-6 py-3 sm:px-10">
          {t(needsOptions ? 'common.selectOptions' : 'common.addToCart')}
        </button>
      </div>
    </div>
  );
}
