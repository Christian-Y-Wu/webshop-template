import { imageFor, priceFor, productMapById } from '@/lib/data/products';
import type { CartLine } from '@/lib/types';

/* ==========================================================================
   CART RULES — pure functions the store provider builds on.

   A cart lives in the visitor's browser for weeks. When it is opened again it
   is compared with today's catalogue, so what the cart shows is what checkout
   will charge — not what a sweater cost in October.
   ========================================================================== */

export const MAX_PER_LINE = 99;

export function lineId(productId: string, color?: string, size?: string): string {
  return [productId, color ?? '', size ?? ''].join('::');
}

/** How many of a product can be in the cart, given what is already there. */
export function roomFor(lines: CartLine[], productId: string, exceptLine?: string): number {
  const stock = productMapById.get(productId)?.stock ?? 0;
  const taken = lines
    .filter((l) => l.productId === productId && l.id !== exceptLine)
    .reduce((sum, l) => sum + l.quantity, 0);
  return Math.max(0, Math.min(stock, MAX_PER_LINE) - taken);
}

function isLine(value: unknown): value is CartLine {
  const l = value as Partial<CartLine> | null;
  return (
    typeof l === 'object' && l !== null &&
    typeof l.id === 'string' && typeof l.productId === 'string' &&
    typeof l.quantity === 'number' && Number.isInteger(l.quantity) && l.quantity > 0
  );
}

/** Bring stored lines up to date. `changed` is true when a buyer should know. */
export function reconcile(stored: unknown): { lines: CartLine[]; changed: boolean } {
  if (!Array.isArray(stored)) return { lines: [], changed: false };
  const lines: CartLine[] = [];
  let changed = false;

  for (const line of stored.filter(isLine)) {
    const product = productMapById.get(line.productId);
    const sizeGone = line.size ? !product?.sizes?.includes(line.size) : Boolean(product?.sizes?.length);
    const colorGone = line.color ? !product?.colors?.some((c) => c.name === line.color) : false;
    const quantity = product ? Math.min(line.quantity, roomFor(lines, product.id)) : 0;
    if (!product || sizeGone || colorGone || quantity === 0) {
      changed = true;
      continue;
    }
    const price = priceFor(product, line.size);
    if (price !== line.price || quantity !== line.quantity) changed = true;
    lines.push({
      ...line,
      title: product.title,
      slug: product.slug,
      image: imageFor(product, line.color),
      compareAtPrice: product.compareAtPrice,
      digital: product.digital,
      price,
      quantity,
    });
  }
  return { lines, changed };
}
