import { siteConfig } from '@/config/site';
import { applyDiscount, checkDiscount } from '@/lib/discounts';
import { isZeroDecimalCurrency } from '@/lib/stripe-currency';

/* ==========================================================================
   ORDER TOTALS — one formula, used by both sides.

   The cart, the checkout summary and the payment provider all have to agree on
   what the buyer owes. They do, because they all call this: shipping and tax
   come from the store's settings (Admin Studio → Payments & checkout), and the
   discount is resolved against the configured codes rather than trusted from
   the request. The server re-prices the cart from the catalogue and recomputes
   the totals before charging anything (see src/lib/pricing.ts).

   Every component is rounded to the currency's smallest unit *before* they are
   summed. PayPal and Mollie reject an order whose parts don't add up to the
   cent, and "10% off 12.95" otherwise produces exactly that.
   ========================================================================== */

export interface TotalsInput {
  price: number;
  quantity: number;
  digital?: boolean;
}

export interface OrderTotals {
  subtotal: number;
  discountAmount: number;
  /** The code that was actually applied (undefined when none matched). */
  discountCode?: string;
  discountDescription?: string;
  shipping: number;
  /** Tax on the order. Part of `total` either way; see `taxIncluded`. */
  tax: number;
  /** True when prices already contain the tax, so `tax` is informational. */
  taxIncluded: boolean;
  total: number;
}

/** Round to the store currency's smallest unit (cents, øre, whole yen). */
export function roundMoney(amount: number): number {
  const factor = isZeroDecimalCurrency(siteConfig.defaultCurrency) ? 1 : 100;
  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

export function computeTotals(lines: TotalsInput[], discountCode?: string): OrderTotals {
  const subtotal = roundMoney(lines.reduce((sum, l) => sum + l.price * l.quantity, 0));

  const needsShipping = lines.some((l) => !l.digital);
  const freeShipping = !needsShipping || subtotal >= siteConfig.freeShippingThreshold;
  const shippingBase = freeShipping ? 0 : siteConfig.checkout.shippingFlatRate;

  const check = discountCode ? checkDiscount(discountCode, subtotal) : undefined;
  const discount = check?.ok ? check.discount : undefined;
  const applied = applyDiscount(subtotal, shippingBase, discount);
  const shipping = roundMoney(applied.shipping);
  const discountAmount = roundMoney(applied.discountAmount);

  const goods = roundMoney(subtotal - discountAmount);
  const rate = siteConfig.checkout.taxRatePercent / 100;
  const { taxIncluded } = siteConfig.checkout;
  // VAT-style prices already contain the tax (delivery included), so extract
  // it for the receipt. Sales-tax-style prices get it added on top.
  const tax = taxIncluded
    ? roundMoney(goods + shipping - (goods + shipping) / (1 + rate))
    : roundMoney(goods * rate);

  return {
    subtotal,
    discountAmount,
    discountCode: discount?.code,
    discountDescription: discount?.description,
    shipping,
    tax,
    taxIncluded,
    total: roundMoney(goods + shipping + (taxIncluded ? 0 : tax)),
  };
}
