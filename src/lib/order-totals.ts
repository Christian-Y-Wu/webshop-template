import { siteConfig } from '@/config/site';
import {
  applyDiscount,
  discountProblem,
  eligibleAmount,
  findDiscount,
  type DiscountLine,
  type DiscountProblem,
} from '@/lib/discounts';
import { roundMoney } from '@/lib/money';
import { quoteShipping, type DeliveryMethod } from '@/lib/shipping';

/* ==========================================================================
   ORDER TOTALS — one formula, used by both sides.

   The cart, the checkout summary and the payment provider all have to agree on
   what the buyer owes. They do, because they all call this: shipping and tax
   come from the store's settings (Admin Studio → Payments & checkout), and the
   discount is resolved against the configured codes rather than trusted from
   the request. The server looks up every price in the catalogue and runs this
   again before charging anything, so a tampered request changes nothing.

   Every part is rounded to the currency's smallest unit before it is added up.
   ========================================================================== */

export interface TotalsInput extends DiscountLine {
  /** One wrapping fee per line, however many units it holds. */
  giftWrap?: boolean;
}

export interface TotalsOptions {
  country?: string;
  method?: DeliveryMethod;
  now?: Date;
}

export interface OrderTotals {
  /** The products alone. */
  items: number;
  giftWrap: number;
  /** items + giftWrap — what the cart calls "Subtotal". */
  subtotal: number;
  discountAmount: number;
  /** The code that was actually applied (undefined when none matched). */
  discountCode?: string;
  discountDescription?: string;
  /** Set when a code was given but doesn't apply, and why. */
  discountProblem?: DiscountProblem;
  shipping: number;
  /** False when the store doesn't deliver to that country. */
  shippingAvailable: boolean;
  tax: number;
  /** True: `tax` is part of the total. False: it was added on top. */
  taxIncluded: boolean;
  total: number;
}

export function computeTotals(
  lines: TotalsInput[],
  discountCode?: string,
  { country, method = 'ship', now }: TotalsOptions = {},
): OrderTotals {
  const { defaultCurrency, giftWrapPrice, checkout } = siteConfig;
  const money = (amount: number) => roundMoney(amount, defaultCurrency);

  const items = money(lines.reduce((sum, l) => sum + money(l.price) * l.quantity, 0));
  const giftWrap = money(lines.filter((l) => l.giftWrap).length * giftWrapPrice);
  const subtotal = money(items + giftWrap);

  const quote = quoteShipping(subtotal, { country, method });

  const found = discountCode ? findDiscount(discountCode) : undefined;
  const problem = discountCode ? discountProblem(found, lines, now) : undefined;
  const discount = problem ? undefined : found;
  const applied = applyDiscount(items, quote.price, discount, discount ? eligibleAmount(lines, discount) : undefined);

  const discountAmount = money(applied.discountAmount);
  const shipping = money(applied.shipping);
  const net = money(subtotal - discountAmount);

  const rate = checkout.taxRatePercent / 100;
  const taxIncluded = checkout.pricesIncludeTax;
  // Included: the tax that is already inside everything paid, delivery too.
  // Added: on the goods, which is how a US sales-tax estimate is shown.
  const tax = money(taxIncluded ? (net + shipping) * (rate / (1 + rate)) : net * rate);

  return {
    items,
    giftWrap,
    subtotal,
    discountAmount,
    discountCode: discount?.code,
    discountDescription: discount?.description,
    discountProblem: problem,
    shipping,
    shippingAvailable: quote.available,
    tax,
    taxIncluded,
    total: money(net + shipping + (taxIncluded ? 0 : tax)),
  };
}
