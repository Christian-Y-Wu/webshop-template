'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Heart } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { ProductGrid } from '@/components/product/product-grid';
import { ShareButton } from '@/components/ui/share-button';
import { siteConfig } from '@/config/site';
import { decodeWishlist, encodeWishlist } from '@/lib/cart-link';
import { getProductById } from '@/lib/data/products';
import type { Product } from '@/lib/types';

export function WishlistContent() {
  const { wishlist, isWishlisted, toggleWishlist, hydrated, t } = useStore();
  const shared = decodeWishlist(useSearchParams().get('items'));

  if (!hydrated) return <p className="text-ink-muted">{t('common.loading')}…</p>;

  const items = wishlist.map((id) => getProductById(id)).filter((p): p is Product => Boolean(p));
  const unsaved = shared.filter((p) => !isWishlisted(p.id));

  return (
    <div className="space-y-12">
      {shared.length > 0 && (
        <section aria-labelledby="shared-wishlist">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h2 id="shared-wishlist" className="font-serif text-xl">{t('wishlist.shared')}</h2>
            {unsaved.length > 0 && (
              <button
                type="button"
                onClick={() => unsaved.forEach((p) => toggleWishlist(p.id))}
                className="btn-outline px-5 py-2.5 text-sm"
              >
                <Heart size={15} aria-hidden /> {t('wishlist.saveAll')}
              </button>
            )}
          </div>
          <ProductGrid products={shared} columns={3} />
        </section>
      )}

      {items.length > 0 ? (
        <section aria-label={t('nav.wishlist')}>
          <div className="mb-6 flex items-center justify-between gap-3">
            <h2 className="font-serif text-xl">{shared.length > 0 && t('nav.wishlist')}</h2>
            <ShareButton
              path={() => `/wishlist?items=${encodeWishlist(wishlist)}`}
              title={`${t('nav.wishlist')} · ${siteConfig.name}`}
              labelKey="wishlist.share"
            />
          </div>
          <ProductGrid products={items} columns={3} />
        </section>
      ) : (
        shared.length === 0 && (
          <div className="rounded-card border border-dashed border-line px-6 py-16 text-center">
            <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-surface-muted">
              <Heart size={26} className="text-ink-muted" aria-hidden />
            </div>
            <h2 className="mt-5 font-serif text-2xl">{t('wishlist.empty')}</h2>
            <p className="mt-2 text-sm text-ink-muted">{t('wishlist.emptyBody')}</p>
            <Link href="/collections/all" className="btn-primary mt-6">{t('nav.shopAll')}</Link>
          </div>
        )
      )}
    </div>
  );
}

export function WishlistHeading() {
  const { t } = useStore();
  return <h1 className="mb-8 font-serif text-3xl lg:text-4xl">{t('nav.wishlist')}</h1>;
}
