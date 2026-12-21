'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { MediaImage } from '@/components/ui/media-image';
import { siteConfig } from '@/config/site';
import { getProductById } from '@/lib/data/products';
import type { Product } from '@/lib/types';
import { cn } from '@/lib/utils';

/** The way from "Compare" on a product to the comparison itself. Stays out of
 *  the way of overlays, the cart and checkout. */
export function CompareBar() {
  const { compare, toggleCompare, hydrated } = useStore();
  const { overlay, quickView, stickyBarVisible } = useUI();
  const pathname = usePathname() ?? '';

  const items = compare.map(getProductById).filter((p): p is Product => Boolean(p));
  const hidden =
    !siteConfig.features.compare ||
    !hydrated ||
    items.length === 0 ||
    overlay !== null ||
    quickView !== null ||
    ['/compare', '/cart', '/checkout'].some((p) => pathname.startsWith(p));
  if (hidden) return null;

  return (
    <div
      role="region"
      aria-label="Products to compare"
      className={cn(
        'fixed left-4 z-[var(--z-sticky)] flex items-center gap-3 rounded-pill border border-line bg-surface py-2 pl-3 pr-2 shadow-lift sm:left-1/2 sm:-translate-x-1/2',
        stickyBarVisible ? 'bottom-24' : 'bottom-4',
      )}
    >
      <ul className="flex gap-1.5">
        {items.map((p) => (
          <li key={p.id} className="group relative h-10 w-9 overflow-hidden rounded-lg">
            <MediaImage seed={p.images[0].seed} src={p.images[0].src} alt="" monogram={false} sizes="36px" />
            <button
              type="button"
              onClick={() => toggleCompare(p.id)}
              aria-label={`Stop comparing ${p.title}`}
              className="absolute inset-0 grid place-items-center bg-ink/50 text-white opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
            >
              <X size={14} />
            </button>
          </li>
        ))}
      </ul>
      <Link href="/compare" className="btn-primary whitespace-nowrap px-4 py-2.5 text-xs">
        Compare {items.length > 1 ? items.length : ''}
      </Link>
    </div>
  );
}
