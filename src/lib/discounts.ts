import { siteConfig, type DiscountCode } from '@/config/site';

/** Case-insensitive lookup against the configured discount codes. */
export function findDiscount(code: string): DiscountCode | undefined {
  const normalized = code.trim().toLowerCase();
  if (!normalized) return undefined;
  return siteConfig.discountCodes.find((d) => d.code.toLowerCase() === normalized);
}

/** Why a code the store knows doesn't apply to this cart. */
export type DiscountProblem = 'unknown' | 'not_started' | 'expired' | 'minimum' | 'no_match';

function live(discount: DiscountCode, now = new Date()): boolean {
  const today = now.toISOString().slice(0, 10);
  return !(discount.startsAt && today < discount.startsAt) && !(discount.endsAt && today > discount.endsAt);
}

/** The offer promised to new subscribers: the first money-off code that works. */
export function welcomeDiscount(now?: Date): DiscountCode | undefined {
  return siteConfig.discountCodes.find((d) => d.kind === 'percent' && Boolean(d.value) && !d.collection && live(d, now));
}

export interface DiscountLine {
  price: number;
  quantity: number;
  /** Collection handles of the product, for codes limited to one. */
  collections?: string[];
}

/** What the code may take money off: everything, or one collection's items. */
export function eligibleAmount(lines: DiscountLine[], discount: DiscountCode): number {
  return lines
    .filter((l) => !discount.collection || l.collections?.includes(discount.collection))
    .reduce((sum, l) => sum + l.price * l.quantity, 0);
}

/** Can this code be used on this cart, today? undefined = yes. */
export function discountProblem(
  discount: DiscountCode | undefined,
  lines: DiscountLine[],
  now: Date = new Date(),
): DiscountProblem | undefined {
  if (!discount) return 'unknown';
  const today = now.toISOString().slice(0, 10);
  if (discount.startsAt && today < discount.startsAt) return 'not_started';
  if (discount.endsAt && today > discount.endsAt) return 'expired';
  const items = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
  if (discount.minSubtotal && items < discount.minSubtotal) return 'minimum';
  if (discount.collection && eligibleAmount(lines, discount) === 0) return 'no_match';
  return undefined;
}

export interface DiscountResult {
  subtotal: number;
  /** What the buyer pays for shipping, after a free-shipping code. */
  shipping: number;
  /** Money off the items. Never includes shipping: that is already in `shipping`. */
  discountAmount: number;
  total: number;
}

/**
 * Apply a resolved discount to a subtotal/shipping pair. `eligible` is the part
 * of the subtotal the code covers (default: all of it).
 */
export function applyDiscount(
  subtotal: number,
  shipping: number,
  discount?: DiscountCode,
  eligible: number = subtotal,
): DiscountResult {
  if (!discount) {
    return { subtotal, shipping, discountAmount: 0, total: subtotal + shipping };
  }

  if (discount.kind === 'freeShipping') {
    return { subtotal, shipping: 0, discountAmount: 0, total: subtotal };
  }

  const wanted = discount.kind === 'fixed' ? (discount.value ?? 0) : eligible * ((discount.value ?? 0) / 100);
  // Never more than the items it applies to: a code can't pay for the shipping.
  const discountAmount = Math.min(Math.max(0, wanted), eligible);
  return { subtotal, shipping, discountAmount, total: subtotal - discountAmount + shipping };
}
