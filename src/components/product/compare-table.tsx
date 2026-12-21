'use client';

import Link from 'next/link';
import { Scale, X } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { MediaImage } from '@/components/ui/media-image';
import { Price } from '@/components/ui/price';
import { StarRating } from '@/components/ui/star-rating';
import { getProductById } from '@/lib/data/products';
import { hasPriceRange, lowestPrice } from '@/lib/pricing';
import { showRating } from '@/lib/social-proof';
import type { Product } from '@/lib/types';

interface Row {
  label: string;
  cell: (p: Product) => React.ReactNode;
}

/** Side-by-side comparison. Rows that no chosen product can fill are left out. */
export function CompareTable() {
  const { compare, toggleCompare, hydrated } = useStore();
  const { openQuickView } = useUI();

  if (!hydrated) return <div className="container-page py-24 text-center text-ink-muted">Loading…</div>;

  const items = compare.map(getProductById).filter((p): p is Product => Boolean(p));

  if (items.length === 0) {
    return (
      <div className="container-page py-24 text-center">
        <Scale size={32} className="mx-auto text-ink-muted" />
        <h1 className="mt-6 font-serif text-3xl">Nothing to compare yet</h1>
        <p className="mt-3 text-ink-soft">Press “Compare” on up to four products to see them side by side.</p>
        <Link href="/collections/all" className="btn-primary mt-8">
          Browse products
        </Link>
      </div>
    );
  }

  const specLabels = [...new Set(items.flatMap((p) => (p.specs ?? []).map((s) => s.label)))];
  const rows: Row[] = [
    {
      label: 'Rating',
      cell: (p) =>
        showRating(p) ? (
          <span className="inline-flex items-center gap-2">
            <StarRating rating={p.rating.rating} size={13} /> {p.rating.rating}
          </span>
        ) : null,
    },
    { label: 'Availability', cell: (p) => (p.stock > 0 ? 'In stock' : 'Sold out') },
    {
      label: 'Colours',
      cell: (p) =>
        p.colors?.length ? (
          <span className="flex flex-wrap gap-1.5">
            {p.colors.map((c) => (
              <span
                key={c.name}
                role="img"
                aria-label={c.name}
                title={c.name}
                className="h-5 w-5 rounded-full ring-1 ring-inset ring-black/10"
                style={{ background: c.hex }}
              />
            ))}
          </span>
        ) : null,
    },
    { label: 'Sizes', cell: (p) => p.sizes?.join(', ') },
    ...specLabels.map((label) => ({
      label,
      cell: (p: Product) => p.specs?.find((s) => s.label === label)?.value,
    })),
    { label: 'Materials', cell: (p) => p.materials },
    { label: 'Care', cell: (p) => p.care },
  ];
  const filled = rows.filter((row) => items.some((p) => row.cell(p)));

  return (
    <div className="container-page py-8 lg:py-12">
      <h1 className="font-serif text-3xl lg:text-4xl">Compare</h1>
      <p className="mt-1 text-sm text-ink-muted">
        {items.length} of 4 products
        {items.length === 1 && ' — add another to see the differences'}
      </p>

      {/* Wide content scrolls inside its own box; the labels stay in view. */}
      <div className="mt-8 overflow-x-auto rounded-card border border-line bg-surface" tabIndex={0} role="region" aria-label="Product comparison">
        <table className="w-full table-fixed border-collapse text-left text-sm" style={{ minWidth: 112 + items.length * 180, maxWidth: 144 + items.length * 320 }}>
          <thead>
            <tr>
              <td className="sticky left-0 z-10 w-28 bg-surface p-4 sm:w-36" />
              {items.map((p) => (
                <th key={p.id} scope="col" className="p-4 align-top font-normal">
                  <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-surface-muted">
                    <Link href={`/products/${p.slug}`} aria-label={p.title}>
                      <MediaImage seed={p.images[0].seed} src={p.images[0].src} alt={p.images[0].alt} monogram={false} sizes="240px" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => toggleCompare(p.id)}
                      aria-label={`Remove ${p.title}`}
                      className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full bg-surface/90 text-ink shadow-soft hover:bg-surface"
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <Link href={`/products/${p.slug}`} className="mt-3 block font-medium text-ink hover:text-accent">
                    {p.title}
                  </Link>
                  <Price amount={lowestPrice(p)} compareAt={p.compareAtPrice} from={hasPriceRange(p)} size="sm" className="mt-1" />
                  <button
                    type="button"
                    onClick={() => openQuickView(p)}
                    disabled={p.stock <= 0}
                    className="btn-primary mt-3 w-full px-3 py-2.5 text-xs"
                  >
                    {p.stock <= 0 ? 'Sold out' : 'Add to cart'}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filled.map((row) => (
              <tr key={row.label} className="border-t border-line align-top">
                <th scope="row" className="sticky left-0 z-10 bg-surface p-4 text-xs font-medium text-ink-muted">
                  {row.label}
                </th>
                {items.map((p) => (
                  <td key={p.id} className="p-4 text-ink-soft">
                    {row.cell(p) || <span className="text-ink-muted">—</span>}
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
