import { applyStoreSettings, siteDefaults } from '@/config/site';
import { validateSettings, type StoreSettings } from '@/config/settings-schema';
import { validateProducts } from '@/lib/admin/validate-products';
import { collections } from '@/lib/data/collections';
import { demoCatalog } from '@/lib/data/products';
import type { Product } from '@/lib/types';

/* ==========================================================================
   What must be true before a file is written — for a save from the studio and
   for restoring an old version alike. Settings and products are checked
   against each other: neither may leave the store without the product its
   front page is built around.
   ========================================================================== */

function catalogueProblems(settings: StoreSettings, products: Product[]): string[] {
  const effective = applyStoreSettings(siteDefaults, settings);
  const slugs = new Set([
    ...products.map((p) => p.slug),
    ...(effective.hideDemoCatalog ? [] : demoCatalog.map((p) => p.slug)),
  ]);
  if (slugs.size === 0) {
    return ['The store needs at least one product — add yours before hiding the demo catalogue.'];
  }
  if (!slugs.has(effective.featuredProductSlug)) {
    return [
      `The featured product ("${effective.featuredProductSlug}") doesn’t exist in the catalogue. ` +
        'Pick another one in Store settings → Store mode first.',
    ];
  }
  return [];
}

export function settingsProblems(input: unknown, products: Product[]): string[] {
  const problems = validateSettings(input);
  return problems.length > 0 ? problems : catalogueProblems(input as StoreSettings, products);
}

export function productsProblems(input: unknown, settings: StoreSettings): string[] {
  const { errors, products } = validateProducts(input, {
    collectionHandles: new Set(collections.map((c) => c.handle)),
    reservedIds: new Set(demoCatalog.map((p) => p.id)),
    reservedSlugs: new Set(demoCatalog.map((p) => p.slug)),
  });
  return errors.length > 0 ? errors : catalogueProblems(settings, products);
}
