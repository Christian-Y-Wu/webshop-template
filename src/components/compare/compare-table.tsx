'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Check, Minus, Scale, X } from 'lucide-react';
import { useAddToCart } from '@/components/product/use-add-to-cart';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { MediaImage } from '@/components/ui/media-image';
import { ProductPrice } from '@/components/ui/price';
import { ShareButton } from '@/components/ui/share-button';
import { StarRating } from '@/components/ui/star-rating';
import { siteConfig } from '@/config/site';
import { decodeWishlist, encodeWishlist } from '@/lib/cart-link';
import { productMapById } from '@/lib/data/products';
import type { Product } from '@/lib/types';
import { cn, compactNumber } from '@/lib/utils';

interface Row {
  label: string;
  /** What two products are compared on; the same for all = no difference. */
  value: (p: Product) => string;
  render?: (p: Product) => React.ReactNode;
}

/**
 * Up to four products side by side. The rows are whatever these products have:
 * every specification label that occurs on one of them becomes a line.
 */
export function CompareTable() {
  const { compare, toggleCompare, hydrated, t } = useStore();
  const { openQuickView } = useUI();
  const addToCart = useAddToCart();
  const linked = useSearchParams().get('items');
  const [differences, setDifferences] = useState(false);

  // A shared link shows its own products and leaves the visitor's list alone.
  const shared = useMemo(() => decodeWishlist(linked).slice(0, 4), [linked]);
  const products = shared.length
    ? shared
    : compare.map((id) => productMapById.get(id)).filter((p): p is Product => Boolean(p));

  if (!hydrated) return <p className="py-16 text-center text-ink-muted">{t('common.loading')}…</p>;

  if (products.length === 0) {
    return (
      <div className="mx-auto max-w-md rounded-card border border-dashed border-line px-6 py-16 text-center">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-surface-muted">
          <Scale size={26} className="text-ink-muted" aria-hidden />
        </div>
        <h2 className="mt-5 font-serif text-2xl">{t('compare.empty')}</h2>
        <p className="mt-2 text-sm text-ink-muted">{t('compare.emptyBody')}</p>
        <Link href="/collections/all" className="btn-primary mt-6">{t('nav.shopAll')}</Link>
      </div>
    );
  }

  const specLabels = [...new Set(products.flatMap((p) => p.specs?.map((s) => s.label) ?? []))];
  const list = (values?: string[]) => values?.join(', ') ?? '';
  const all: Row[] = [
    ...(siteConfig.features.reviews && products.some((p) => p.rating.count > 0)
      ? [
          {
            label: t('compare.rating'),
            value: (p: Product) => (p.rating.count ? String(p.rating.rating) : ''),
            render: (p: Product) => (
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <StarRating rating={p.rating.rating} size={13} /> {p.rating.rating} ({compactNumber(p.rating.count)})
              </span>
            ),
          },
        ]
      : []),
    {
      label: t('compare.stock'),
      value: (p) => t(p.stock > 0 ? 'common.inStock' : 'common.soldOut'),
      render: (p) => (
        <span className={cn('inline-flex items-center gap-1.5', p.stock > 0 ? 'text-success' : 'text-ink-muted')}>
          {p.stock > 0 && <Check size={14} aria-hidden />} {t(p.stock > 0 ? 'common.inStock' : 'common.soldOut')}
        </span>
      ),
    },
    { label: t('compare.colours'), value: (p) => list(p.colors?.map((c) => c.name)) },
    { label: t('compare.sizes'), value: (p) => list(p.sizes) },
    ...specLabels.map((label) => ({
      label,
      value: (p: Product) => p.specs?.find((s) => s.label === label)?.value ?? '',
    })),
    { label: t('compare.materials'), value: (p) => p.materials ?? '' },
    { label: t('product.careLabel'), value: (p) => p.care ?? '' },
  ];
  const rows = all
    .filter((row) => products.some((p) => row.value(p)))
    .filter((row) => !differences || new Set(products.map(row.value)).size > 1);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
          <input
            type="checkbox"
            checked={differences}
            onChange={(e) => setDifferences(e.target.checked)}
            className="h-4 w-4 accent-[rgb(var(--color-accent))]"
          />
          {t('compare.differences')}
        </label>
        <ShareButton
          path={() => `/compare?items=${encodeWishlist(products.map((p) => p.id))}`}
          title={t('compare.title')}
        />
      </div>

      {/* Four columns don't fit a phone: the table scrolls, the labels stay. */}
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('compare.title')}>
        <table
          className="w-full border-collapse text-left text-sm"
          // Two products shouldn’t fill a wide screen.
          style={{ maxWidth: `${10 + products.length * 18}rem` }}
        >
          <thead>
            <tr>
              <td className="sticky left-0 z-10 w-28 min-w-28 bg-canvas sm:w-40" />
              {products.map((p) => (
                <th key={p.id} scope="col" className="w-56 min-w-44 px-3 pb-5 align-top font-normal">
                  <div className="relative">
                    <Link href={`/products/${p.slug}`} className="relative block aspect-[4/5] overflow-hidden rounded-card">
                      <MediaImage
                        seed={p.images[0].seed}
                        src={p.images[0].src}
                        alt={p.images[0].alt}
                        monogram={false}
                        sizes="224px"
                      />
                    </Link>
                    {shared.length === 0 && (
                      <button
                        type="button"
                        onClick={() => toggleCompare(p.id)}
                        aria-label={`${t('cart.remove')}: ${p.title}`}
                        className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-surface/90 text-ink shadow-soft hover:bg-surface"
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                  <Link href={`/products/${p.slug}`} className="mt-3 block font-medium text-ink hover:text-accent">
                    {p.title}
                  </Link>
                  <ProductPrice product={p} className="mt-1" />
                  <button
                    type="button"
                    disabled={p.stock <= 0}
                    onClick={() => (p.sizes?.length ? openQuickView(p) : addToCart({ product: p }))}
                    className="btn-primary mt-3 w-full px-3 py-2.5 text-[13px] disabled:opacity-50"
                  >
                    {t(p.stock <= 0 ? 'common.soldOut' : p.sizes?.length ? 'common.selectOptions' : 'common.addToCart')}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-t border-line">
                <th scope="row" className="sticky left-0 z-10 bg-canvas py-3.5 pr-3 align-top font-medium text-ink-muted">
                  {row.label}
                </th>
                {products.map((p) => (
                  <td key={p.id} className="px-3 py-3.5 align-top text-ink-soft">
                    {row.value(p) ? (row.render?.(p) ?? row.value(p)) : <Minus size={14} className="text-ink-muted" aria-label="–" />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
