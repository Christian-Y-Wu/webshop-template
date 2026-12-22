import { isHttpsUrl, isOwnPath } from '@/lib/security/urls';
import type { Product } from '@/lib/types';

/* ==========================================================================
   Validation for products submitted from the Admin Studio. Returns
   human-readable problems (empty = valid). Deliberately checks the fields
   the storefront actually renders — everything else is optional.
   ========================================================================== */

/** A photo: a file in /public, or an https address. Never http, never script. */
function isImageSource(src: string): boolean {
  return isOwnPath(src) || isHttpsUrl(src);
}

/** Longest text a field may hold — a page of copy, not a book. */
const MAX_TEXT: Record<string, number> = {
  title: 160, subtitle: 200, tagline: 200, description: 5000, materials: 2000, care: 2000, ingredients: 4000,
  shippingNote: 600, brand: 100,
};

const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1_000_000;

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function validateProducts(
  input: unknown,
  opts: { collectionHandles: Set<string>; reservedIds?: Set<string>; reservedSlugs?: Set<string> },
): { errors: string[]; products: Product[] } {
  const errors: string[] = [];
  if (!Array.isArray(input)) return { errors: ['Products payload must be an array.'], products: [] };
  if (input.length > 500) return { errors: ['Too many products (max 500).'], products: [] };

  const ids = new Set<string>();
  const slugs = new Set<string>();

  input.forEach((raw, index) => {
    const label = `Product ${index + 1}`;
    if (typeof raw !== 'object' || raw === null) {
      errors.push(`${label}: must be an object.`);
      return;
    }
    const p = raw as Record<string, unknown>;

    for (const key of ['id', 'slug', 'title', 'description'] as const) {
      if (typeof p[key] !== 'string' || !(p[key] as string).trim()) {
        errors.push(`${label}: "${key}" is required.`);
      }
    }
    const slug = String(p.slug ?? '');
    const id = String(p.id ?? '');
    if (slug && !SLUG_RE.test(slug)) {
      errors.push(`${label}: slug "${slug}" must be lowercase letters, digits and dashes.`);
    }
    if (slug) {
      if (slugs.has(slug)) errors.push(`Duplicate slug "${slug}".`);
      if (opts.reservedSlugs?.has(slug)) errors.push(`Slug "${slug}" collides with a demo product. Pick another or hide the demo catalogue.`);
      slugs.add(slug);
    }
    if (id) {
      if (ids.has(id)) errors.push(`Duplicate id "${id}".`);
      if (opts.reservedIds?.has(id)) errors.push(`Id "${id}" collides with a demo product.`);
      ids.add(id);
    }

    if (typeof p.price !== 'number' || !Number.isFinite(p.price) || p.price < 0 || p.price > 1_000_000) {
      errors.push(`${label}: price must be a number between 0 and 1,000,000.`);
    }
    if (
      p.compareAtPrice !== undefined &&
      p.compareAtPrice !== null &&
      !isAmount(p.compareAtPrice)
    ) {
      errors.push(`${label}: compareAtPrice must be a number or empty.`);
    }
    if (typeof p.stock !== 'number' || !Number.isInteger(p.stock) || p.stock < 0) {
      errors.push(`${label}: stock must be a whole number ≥ 0.`);
    }

    if (!Array.isArray(p.images) || p.images.length === 0) {
      errors.push(`${label}: needs at least one image (a seed is enough).`);
    } else {
      for (const img of p.images as unknown[]) {
        const i = img as Record<string, unknown>;
        if (!i || typeof i.seed !== 'string' || typeof i.alt !== 'string') {
          errors.push(`${label}: every image needs a "seed" and an "alt" text.`);
          break;
        }
        if (i.src !== undefined && i.src !== '' && (typeof i.src !== 'string' || !isImageSource(i.src))) {
          errors.push(`${label}: a photo must be an https:// address or a file like /photos/shirt.jpg.`);
        }
      }
    }

    if (!Array.isArray(p.collections) || p.collections.length === 0) {
      errors.push(`${label}: assign at least one collection (e.g. "all").`);
    } else {
      for (const handle of p.collections as unknown[]) {
        if (typeof handle !== 'string' || !opts.collectionHandles.has(handle)) {
          errors.push(`${label}: collection "${String(handle)}" doesn't exist in collections.ts.`);
        }
      }
    }

    for (const [key, max] of Object.entries(MAX_TEXT)) {
      const text = p[key];
      if (text === undefined || text === null) continue;
      if (typeof text !== 'string') errors.push(`${label}: "${key}" must be text.`);
      else if (text.length > max) errors.push(`${label}: "${key}" is longer than ${max} characters.`);
    }

    // Colours end up in a style attribute, so only a colour gets through.
    if (p.colors !== undefined) {
      const ok =
        Array.isArray(p.colors) &&
        (p.colors as Record<string, unknown>[]).every(
          (c) => typeof c?.name === 'string' && c.name.trim() && typeof c.hex === 'string' && /^#[0-9a-f]{3,8}$/i.test(c.hex),
        );
      if (!ok) errors.push(`${label}: every colour needs a name and a hex value like #1a1816.`);
      else if ((p.colors as { image?: unknown }[]).some((c) => c.image !== undefined && !(typeof c.image === 'string' && isImageSource(c.image)))) {
        errors.push(`${label}: a colour’s photo is an https:// address, or a file in /public like /photos/blue.jpg.`);
      }
    }

    const sizes = p.sizes;
    if (sizes !== undefined) {
      if (!Array.isArray(sizes) || sizes.some((x) => typeof x !== 'string' || !x.trim() || x.length > 40)) {
        errors.push(`${label}: sizes must be a list of short texts.`);
      } else if (new Set(sizes).size !== sizes.length) {
        errors.push(`${label}: the same size is listed twice.`);
      }
    }
    if (p.sizePrices !== undefined) {
      const prices = p.sizePrices as Record<string, unknown> | null;
      if (typeof prices !== 'object' || prices === null || Array.isArray(prices)) {
        errors.push(`${label}: size prices must be a price per size.`);
      } else {
        for (const [size, price] of Object.entries(prices)) {
          if (!Array.isArray(sizes) || !sizes.includes(size)) errors.push(`${label}: there is a price for "${size}", but no such size.`);
          else if (!isAmount(price)) errors.push(`${label}: the price for size "${size}" must be zero or more.`);
        }
      }
    }
    if (p.lowestPrice30d !== undefined && p.lowestPrice30d !== null && !isAmount(p.lowestPrice30d)) {
      errors.push(`${label}: the lowest price in 30 days must be zero or more, or empty.`);
    }
    if (p.digital !== undefined && typeof p.digital !== 'boolean') errors.push(`${label}: "digital" must be true or false.`);

    if (p.reviews !== undefined) {
      const ok =
        Array.isArray(p.reviews) &&
        p.reviews.length <= 500 &&
        (p.reviews as Record<string, unknown>[]).every(
          (r) =>
            typeof r?.author === 'string' && r.author.trim() && typeof r.body === 'string' && r.body.length <= 4000 &&
            typeof r.title === 'string' && typeof r.rating === 'number' && r.rating >= 1 && r.rating <= 5 &&
            typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && typeof r.verified === 'boolean',
        );
      if (!ok) errors.push(`${label}: every review needs a name, 1–5 stars, a date and a text.`);
    }

    if (p.rating !== undefined) {
      const r = p.rating as Record<string, unknown>;
      if (
        typeof r !== 'object' || r === null ||
        typeof r.rating !== 'number' || (r.rating as number) < 0 || (r.rating as number) > 5 ||
        typeof r.count !== 'number' || (r.count as number) < 0
      ) {
        errors.push(`${label}: rating must be { rating: 0–5, count: ≥0 }.`);
      }
    }
  });

  return { errors, products: input as Product[] };
}
