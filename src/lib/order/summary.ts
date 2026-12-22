import { siteConfig } from '@/config/site';
import { countryName } from '@/lib/countries';
import { roundMoney } from '@/lib/money';
import type { DeliveryMethod } from '@/lib/shipping';
import { addressLines } from './address';
import { lineTitle } from './price-cart';
import type { Order, OrderStatus, OrderSummary } from './types';

/* ==========================================================================
   ORDER SUMMARY — and how it survives a trip to a payment provider.

   The template has no database. Between "Pay" and "paid" the order lives with
   the provider: it is packed into the payment's metadata, and read back when
   the provider reports that the money arrived. That is what makes a complete
   order email possible without storing customers anywhere of our own.
   ========================================================================== */

export function summarize(order: Order, provider: string, status: OrderStatus): OrderSummary {
  const { totals, customer } = order;
  return {
    reference: order.reference,
    provider,
    status,
    currency: order.currency,
    lines: order.lines.map((line) => ({
      title: lineTitle(line) + (line.giftWrap ? ' (gift wrapped)' : ''),
      quantity: line.quantity,
      amount: roundMoney(line.price * line.quantity, order.currency),
    })),
    giftWrap: totals.giftWrap,
    discount: totals.discountAmount,
    discountCode: totals.discountCode,
    shipping: totals.shipping,
    tax: totals.tax,
    taxIncluded: totals.taxIncluded,
    total: totals.total,
    method: order.method,
    email: customer.email || undefined,
    name: customer.name || undefined,
    phone: customer.phone,
    note: customer.note,
    address: customer.address && addressLines(customer.address, countryName(customer.address.country, 'en')),
    locale: order.locale,
  };
}

/* ---- Packing --------------------------------------------------------------
   Short keys, because metadata is small. `status` and `provider` are not
   packed: they are whatever the provider says when it comes back. */

export function packSummary(s: OrderSummary): string {
  return JSON.stringify({
    r: s.reference,
    c: s.currency,
    l: s.lines.map((l) => [l.title, l.quantity, l.amount]),
    w: s.giftWrap || undefined,
    d: s.discount ? [s.discount, s.discountCode] : undefined,
    s: s.shipping || undefined,
    x: s.tax ? [s.tax, s.taxIncluded ? 1 : 0] : undefined,
    t: s.total,
    m: s.method === 'ship' ? undefined : s.method,
    e: s.email,
    n: s.name,
    p: s.phone,
    o: s.note,
    a: s.address,
    g: s.locale,
  });
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

export function unpackSummary(packed: string, provider: string, status: OrderStatus): OrderSummary | null {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(packed) as Record<string, unknown>;
  } catch {
    return null;
  }
  const reference = str(raw?.r);
  if (!reference) return null;
  const [discount, discountCode] = Array.isArray(raw.d) ? raw.d : [];
  const [tax, included] = Array.isArray(raw.x) ? raw.x : [];
  return {
    reference,
    provider,
    status,
    currency: str(raw.c) ?? siteConfig.defaultCurrency,
    lines: (Array.isArray(raw.l) ? raw.l : [])
      .filter(Array.isArray)
      .map(([title, quantity, amount]) => ({ title: String(title), quantity: num(quantity), amount: num(amount) })),
    giftWrap: num(raw.w),
    discount: num(discount),
    discountCode: str(discountCode),
    shipping: num(raw.s),
    tax: num(tax),
    taxIncluded: included === 1,
    total: num(raw.t),
    method: (str(raw.m) as DeliveryMethod | undefined) ?? 'ship',
    email: str(raw.e),
    name: str(raw.n),
    phone: str(raw.p),
    note: str(raw.o),
    address: Array.isArray(raw.a) ? raw.a.map(String) : undefined,
    locale: str(raw.g) ?? siteConfig.defaultLanguage,
  };
}

/** Stripe: up to 50 keys of 500 characters. We use `order_1`, `order_2` … */
export function toMetadata(packed: string, chunk = 500, maxKeys = 40): Record<string, string> | null {
  const parts: Record<string, string> = {};
  const count = Math.ceil(packed.length / chunk);
  if (count > maxKeys) return null;
  for (let i = 0; i < count; i++) parts[`order_${i + 1}`] = packed.slice(i * chunk, (i + 1) * chunk);
  return parts;
}

export function fromMetadata(metadata: Record<string, string> | null | undefined): string {
  let packed = '';
  for (let i = 1; metadata?.[`order_${i}`] !== undefined; i++) packed += metadata[`order_${i}`];
  return packed;
}
