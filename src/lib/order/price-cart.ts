import { siteConfig } from '@/config/site';
import { getProduct, getProductById, priceFor } from '@/lib/data/products';
import type { Product } from '@/lib/types';

/* ==========================================================================
   PRICE THE CART — the server's own version of what is being bought.

   The browser says WHICH products, in what colour and size, and how many. It
   never says what they cost. Title and price are looked up here, in the same
   catalogue the product page renders from, so changing the request changes
   nothing — and a cart left open for a week can't buy at last week's price.
   ========================================================================== */

export const MAX_LINES = 50;
export const MAX_QUANTITY = 99;

export interface PricedLine {
  productId: string;
  slug: string;
  title: string;
  color?: string;
  size?: string;
  price: number;
  quantity: number;
  giftWrap: boolean;
  digital: boolean;
  collections: string[];
}

export type CartProblemCode = 'unavailable' | 'option' | 'sold_out' | 'limited';

export interface CartProblem {
  code: CartProblemCode;
  title: string;
  /** For 'limited': how many there are. */
  available?: number;
}

export interface PricedCart {
  lines: PricedLine[];
  problems: CartProblem[];
}

function text(value: unknown, max = 120): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
}

function find(line: Record<string, unknown>): Product | undefined {
  const id = text(line.productId);
  const slug = text(line.slug);
  return (id && getProductById(id)) || (slug && getProduct(slug)) || undefined;
}

export function priceCart(input: unknown): PricedCart {
  const lines: PricedLine[] = [];
  const problems: CartProblem[] = [];
  if (!Array.isArray(input)) return { lines, problems };

  /** Units already asked for, per product: two sizes share one stock number. */
  const taken = new Map<string, number>();

  for (const raw of input.slice(0, MAX_LINES)) {
    if (typeof raw !== 'object' || raw === null) continue;
    const line = raw as Record<string, unknown>;
    const quantity = line.quantity;
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1) continue;

    const product = find(line);
    if (!product) {
      problems.push({ code: 'unavailable', title: text(line.title, 80) ?? 'An item in your cart' });
      continue;
    }

    const color = text(line.color);
    const size = text(line.size);
    const badColor = color && !product.colors?.some((c) => c.name === color);
    const badSize = size ? !product.sizes?.includes(size) : Boolean(product.sizes?.length);
    if (badColor || badSize) {
      problems.push({ code: 'option', title: product.title });
      continue;
    }

    const before = taken.get(product.id) ?? 0;
    const available = Math.max(0, Math.min(product.stock, MAX_QUANTITY) - before);
    if (available === 0) {
      problems.push({ code: 'sold_out', title: product.title });
      continue;
    }
    if (quantity > available) {
      problems.push({ code: 'limited', title: product.title, available });
      continue;
    }
    taken.set(product.id, before + quantity);

    lines.push({
      productId: product.id,
      slug: product.slug,
      title: product.title,
      color,
      size,
      price: priceFor(product, size),
      quantity,
      giftWrap: line.giftWrap === true && siteConfig.features.giftWrap && !product.digital,
      digital: product.digital === true,
      collections: product.collections,
    });
  }

  return { lines, problems };
}

/** "Aria Merino Sweater — Oat, M" — what ends up on the packing slip. */
export function lineTitle(line: Pick<PricedLine, 'title' | 'color' | 'size'>): string {
  const variant = [line.color, line.size].filter(Boolean).join(', ');
  return variant ? `${line.title} — ${variant}` : line.title;
}
