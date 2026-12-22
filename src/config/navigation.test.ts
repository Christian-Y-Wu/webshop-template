import { describe, expect, it } from 'vitest';
import { footerNav, mainNav } from '@/config/navigation';
import { siteConfig } from '@/config/site';
import { collectionMap } from '@/lib/data/collections';
import { contentPages } from '@/lib/data/pages';
import { getProduct } from '@/lib/data/products';

/** Every address the menus use, however deep. */
function hrefs(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(hrefs);
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, v]) => (key === 'href' && typeof v === 'string' ? [v] : hrefs(v)));
}

const PAGES = new Set(['/', '/blog', '/collections', '/pages/contact', '/pages/faq', '/pages/withdraw', '/account/orders']);

describe('menus', () => {
  it.each([...new Set(hrefs([mainNav, footerNav]))])('%s leads somewhere', (href) => {
    const [path, hash] = href.split('#');
    if (hash === 'reviews') expect(siteConfig.features.reviews).toBe(true);
    if (PAGES.has(path)) return;
    const [, kind, slug] = path.split('/');
    if (kind === 'collections') expect(collectionMap.has(slug.split('?')[0])).toBe(true);
    else if (kind === 'products') expect(getProduct(slug)).toBeTruthy();
    else if (kind === 'pages') expect(contentPages.some((p) => p.slug === slug)).toBe(true);
    else if (kind !== 'blog') throw new Error(`Unknown address: ${href}`);
  });
});
