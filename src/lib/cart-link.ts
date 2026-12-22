import { getProduct, priceFor, productMapById } from '@/lib/data/products';
import type { CartLine, Product } from '@/lib/types';

/* ==========================================================================
   CART LINKS — a cart, or a wishlist, that fits in a link.

     /cart?items=aria-merino-sweater~Oat~M~2,lumen-soy-candle&code=WELCOME10
     /wishlist?items=orbit-leather-tote,lumen-soy-candle

   For "look what I found", for a customer who asks which three things to buy,
   and for a newsletter button that opens a ready-filled cart. A link only ever
   names products: prices come from the catalogue when it is opened, and
   nothing lands in the visitor's cart before they say yes.
   ========================================================================== */

const MAX_ITEMS = 20;

export interface LinkedItem {
  product: Product;
  color?: string;
  size?: string;
  quantity: number;
}

export function encodeCart(lines: Pick<CartLine, 'slug' | 'color' | 'size' | 'quantity'>[]): string {
  return lines
    .slice(0, MAX_ITEMS)
    .map((l) => {
      const parts = [l.slug, l.color ?? '', l.size ?? '', l.quantity > 1 ? String(l.quantity) : ''];
      while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
      return parts.map(encodeURIComponent).join('~');
    })
    .join(',');
}

const decode = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return '';
  }
};

export function decodeCart(param: string | null | undefined): LinkedItem[] {
  if (!param) return [];
  const items: LinkedItem[] = [];
  for (const entry of param.slice(0, 4000).split(',').slice(0, MAX_ITEMS)) {
    const [slug, color, size, quantity] = entry.split('~').map(decode);
    const product = getProduct(slug);
    if (!product || product.stock <= 0) continue;
    const knownSize = size && product.sizes?.includes(size) ? size : undefined;
    // A size was needed and the link has none we know: leave it out rather
    // than put the wrong one in someone's cart.
    if (product.sizes?.length && !knownSize) continue;
    items.push({
      product,
      color: product.colors?.find((c) => c.name === color)?.name ?? product.colors?.[0]?.name,
      size: knownSize,
      quantity: Math.min(Math.max(1, Number.parseInt(quantity, 10) || 1), product.stock, 99),
    });
  }
  return items;
}

export function linkedTotal(items: LinkedItem[]): number {
  return items.reduce((sum, i) => sum + priceFor(i.product, i.size) * i.quantity, 0);
}

export function encodeWishlist(ids: string[]): string {
  return ids
    .map((id) => productMapById.get(id)?.slug)
    .filter((slug): slug is string => Boolean(slug))
    .slice(0, 50)
    .map(encodeURIComponent)
    .join(',');
}

export function decodeWishlist(param: string | null | undefined): Product[] {
  if (!param) return [];
  const products = param.slice(0, 4000).split(',').slice(0, 50).map((slug) => getProduct(decode(slug)));
  return [...new Set(products.filter((p): p is Product => Boolean(p)))];
}
