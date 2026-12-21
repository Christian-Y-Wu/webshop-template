import { siteConfig, type DiscountCode } from '@/config/site';

/** Case-insensitive lookup against the configured discount codes. */
export function findDiscount(code: string): DiscountCode | undefined {
  const normalized = code.trim().toLowerCase();
  if (!normalized) return undefined;
  return siteConfig.discountCodes.find((d) => d.code.toLowerCase() === normalized);
}

/** Codes run through the end of their last day, in UTC. */
export function isExpired(discount: DiscountCode, now: Date = new Date()): boolean {
  if (!discount.expiresAt) return false;
  const end = new Date(`${discount.expiresAt.slice(0, 10)}T23:59:59.999Z`);
  return !Number.isNaN(end.getTime()) && now > end;
}

export type DiscountCheck =
  | { ok: true; discount: DiscountCode }
  | { ok: false; reason: 'unknown' | 'expired' }
  | { ok: false; reason: 'minimum'; discount: DiscountCode; minimum: number };

/** Is this code usable on a cart of this size, today? */
export function checkDiscount(code: string, subtotal: number, now?: Date): DiscountCheck {
  const discount = findDiscount(code);
  if (!discount) return { ok: false, reason: 'unknown' };
  if (isExpired(discount, now)) return { ok: false, reason: 'expired' };
  const minimum = discount.minSubtotal ?? 0;
  if (subtotal < minimum) return { ok: false, reason: 'minimum', discount, minimum };
  return { ok: true, discount };
}

/** The offer promised to new subscribers: the first live money-off code. */
export function welcomeDiscount(): DiscountCode | undefined {
  return siteConfig.discountCodes.find((d) => d.kind === 'percent' && d.value && !isExpired(d));
}

export interface DiscountResult {
  subtotal: number;
  shipping: number;
  /** Money off the goods. Waived shipping shows up in `shipping`, not here. */
  discountAmount: number;
  total: number;
}

/** Apply a resolved discount to a subtotal/shipping pair. */
export function applyDiscount(subtotal: number, shipping: number, discount?: DiscountCode): DiscountResult {
  if (!discount) {
    return { subtotal, shipping, discountAmount: 0, total: subtotal + shipping };
  }

  if (discount.kind === 'freeShipping') {
    // Shipping drops to zero and that is the whole discount. Reporting the
    // waived fee as `discountAmount` too would take it off the goods as well.
    return { subtotal, shipping: 0, discountAmount: 0, total: subtotal };
  }

  const value = discount.value ?? 0;
  const raw = discount.kind === 'fixed' ? value : subtotal * (value / 100);
  const discountAmount = Math.min(subtotal, Math.max(0, raw));
  return { subtotal, shipping, discountAmount, total: subtotal - discountAmount + shipping };
}
