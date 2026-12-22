'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Scale, X } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { siteConfig } from '@/config/site';
import { cn } from '@/lib/utils';

/** The way from "Compare" on a product to the page that does it. Appears with
 *  the second product — one is nothing to compare. */
export function CompareBar() {
  const { compare, toggleCompare, hydrated, t } = useStore();
  const { stickyBarVisible } = useUI();
  const pathname = usePathname() ?? '';
  const inTheWay = /^\/(compare|cart|checkout)/.test(pathname);
  if (!siteConfig.features.compare || !hydrated || compare.length < 2 || inTheWay) return null;

  return (
    <div
      className={cn(
        'fixed left-1/2 z-[var(--z-sticky)] flex -translate-x-1/2 items-center rounded-pill bg-ink text-canvas shadow-lift',
        stickyBarVisible ? 'bottom-24' : 'bottom-5',
      )}
    >
      <Link href="/compare" className="flex items-center gap-2 whitespace-nowrap py-3 pl-5 pr-3 text-sm font-medium">
        <Scale size={16} aria-hidden /> {t('compare.now', { n: compare.length })}
      </Link>
      <button
        type="button"
        onClick={() => compare.forEach(toggleCompare)}
        className="py-3 pl-1 pr-4 opacity-70 hover:opacity-100"
        aria-label={t('compare.clear')}
      >
        <X size={15} />
      </button>
    </div>
  );
}
