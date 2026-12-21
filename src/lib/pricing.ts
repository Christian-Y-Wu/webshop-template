import { siteConfig } from '@/config/site';
import { getProductById } from '@/lib/data/products';
import type { CartLine, Product, ProductImage } from '@/lib/types';

/* ==========================================================================
   PRICING — what a cart line costs, decided by the catalogue.

   The browser keeps a copy of each price so the cart can render instantly,
   but that copy is never what gets charged. `priceCart` looks every line up
   again by product id, so an edited request (or a tab left open since before
   a price change) can't buy a €128 sweater for €1.

   The cart, the checkout summary and /api/checkout all build their totals
   from `toPricedLines`, so gift wrapping, per-size prices and digital goods
   are counted the same way on both sides.
   ========================================================================== */

/** Hard cap per variant, independent of stock. */
export const MAX_QUANTITY = 99;

/** Price of one unit, honouring a per-size price when the product has one. */
export function unitPrice(product: Pick<Product, 'price' | 'sizePrices'>, size?: string): number {
  const bySize = size ? product.sizePrices?.[size] : undefined;
  return typeof bySize === 'number' && bySize > 0 ? bySize : product.price;
}

/** The compare-at price, unless a per-size price makes it meaningless. */
export function unitCompareAt(product: Product, size?: string): number | null {
  const compareAt = product.compareAtPrice ?? null;
  return compareAt && compareAt > unitPrice(product, size) ? compareAt : null;
}

/** True when different sizes cost different amounts ("From $25"). */
export function hasPriceRange(product: Product): boolean {
  return new Set((product.sizes ?? []).map((s) => unitPrice(product, s))).size > 1;
}

export function lowestPrice(product: Product): number {
  const prices = (product.sizes ?? []).map((s) => unitPrice(product, s));
  return prices.length ? Math.min(...prices) : product.price;
}

export function maxQuantity(product: Pick<Product, 'stock'>): number {
  return Math.min(MAX_QUANTITY, Math.max(0, product.stock));
}

export interface PricedLine {
  title: string;
  price: number;
  quantity: number;
  /** Nothing to ship — digital goods never add a delivery charge. */
  digital?: boolean;
}

type LineForPricing = Pick<CartLine, 'title' | 'price' | 'quantity' | 'color' | 'size' | 'giftWrap' | 'digital'>;

/** Cart lines → the rows an order is made of, gift wrapping included. */
export function toPricedLines(lines: LineForPricing[]): PricedLine[] {
  const rows: PricedLine[] = lines.map((l) => {
    const variant = [l.color, l.size].filter(Boolean).join(' / ');
    return {
      title: variant ? `${l.title} (${variant})` : l.title,
      price: l.price,
      quantity: l.quantity,
      digital: l.digital,
    };
  });

  const wrapped = siteConfig.features.giftWrap ? lines.filter((l) => l.giftWrap && !l.digital).length : 0;
  if (wrapped > 0 && siteConfig.giftWrapPrice > 0) {
    rows.push({ title: 'Gift wrapping', price: siteConfig.giftWrapPrice, quantity: wrapped });
  }
  return rows;
}

/** What the browser is allowed to say about a line. Note: no price. */
export interface CartRequestLine {
  productId: string;
  color?: string;
  size?: string;
  quantity: number;
  giftWrap?: boolean;
}

export interface PricedCart {
  lines: CartLine[];
  /** Human-readable reasons the cart can't be ordered as sent. */
  problems: string[];
}

export function lineId(productId: string, color?: string, size?: string) {
  return [productId, color ?? '', size ?? ''].join('::');
}

/** The photo for a colour, falling back to the product's first image. */
export function imageFor(product: Product, color?: string): ProductImage {
  const src = product.colors?.find((c) => c.name === color)?.image;
  if (!src) return product.images[0];
  return (
    product.images.find((i) => i.src === src) ?? {
      seed: `${product.slug}-${color}`,
      alt: `${product.title} in ${color}`,
      src,
    }
  );
}

/** Build a cart line for a product, using today's catalogue price. */
export function buildLine(
  product: Product,
  opts: { color?: string; size?: string; quantity: number; giftWrap?: boolean },
): CartLine {
  // Default the colour *before* deriving the id: "no colour chosen" and "first
  // colour chosen" are the same item and must land on the same line.
  const color = opts.color ?? product.colors?.[0]?.name;
  return {
    id: lineId(product.id, color, opts.size),
    productId: product.id,
    title: product.title,
    slug: product.slug,
    price: unitPrice(product, opts.size),
    compareAtPrice: unitCompareAt(product, opts.size),
    image: imageFor(product, color),
    color,
    size: opts.size,
    quantity: opts.quantity,
    giftWrap: opts.giftWrap ?? false,
    digital: product.digital ?? false,
  };
}

const MAX_LINES = 100;
const text = (v: unknown) => (typeof v === 'string' && v ? v.slice(0, 120) : undefined);

/**
 * Resolve an untrusted cart against the catalogue. Prices, titles and the
 * digital flag come from the product; only the selection comes from the
 * request, and only if that selection actually exists and is in stock.
 */
export function priceCart(input: unknown): PricedCart {
  const lines: CartLine[] = [];
  const problems: string[] = [];
  const perProduct = new Map<string, number>();

  for (const raw of Array.isArray(input) ? input.slice(0, MAX_LINES) : []) {
    const req = (raw ?? {}) as Record<string, unknown>;
    const product = typeof req.productId === 'string' ? getProductById(req.productId) : undefined;
    if (!product) {
      problems.push('An item in your cart is no longer available.');
      continue;
    }

    const quantity = req.quantity;
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      problems.push(`Please check the quantity of ${product.title}.`);
      continue;
    }

    const color = text(req.color);
    const size = text(req.size);
    if (color && !product.colors?.some((c) => c.name === color)) {
      problems.push(`${product.title} isn’t available in ${color}.`);
      continue;
    }
    if (product.sizes?.length ? !size || !product.sizes.includes(size) : Boolean(size)) {
      problems.push(`Please choose a size for ${product.title}.`);
      continue;
    }

    // Stock is per product, so two colours of the same sweater share it.
    const wanted = (perProduct.get(product.id) ?? 0) + quantity;
    perProduct.set(product.id, wanted);
    if (wanted > product.stock) {
      problems.push(
        product.stock > 0 ? `Only ${product.stock} of ${product.title} left.` : `${product.title} is sold out.`,
      );
      continue;
    }

    lines.push(buildLine(product, { color, size, quantity, giftWrap: req.giftWrap === true }));
  }

  return { lines, problems: [...new Set(problems)] };
}

/**
 * Bring a cart restored from localStorage up to date: current prices and
 * photos, quantities within stock, and discontinued products dropped.
 */
export function refreshLines(lines: CartLine[]): CartLine[] {
  const seen = new Map<string, CartLine>();
  for (const line of Array.isArray(lines) ? lines : []) {
    const product = line && getProductById(line.productId);
    if (!product) continue;
    const fresh = buildLine(product, line);
    const quantity = (seen.get(fresh.id)?.quantity ?? 0) + (Number.isInteger(line.quantity) ? line.quantity : 1);
    // Sold out: keep the line so the shopper sees why, checkout will refuse it.
    seen.set(fresh.id, { ...fresh, quantity: Math.max(1, Math.min(quantity, maxQuantity(product) || 1)) });
  }
  return [...seen.values()];
}
