import { currencyDecimals } from '@/lib/money';

export { isZeroDecimalCurrency } from '@/lib/money';

/** Convert a base-currency amount (e.g. dollars) to Stripe's smallest unit. */
export function toStripeAmount(amount: number, currencyCode: string) {
  return Math.round(amount * 10 ** currencyDecimals(currencyCode));
}

/** Convert a Stripe amount (smallest unit) back to a base-currency amount. */
export function fromStripeAmount(amount: number, currencyCode: string) {
  return amount / 10 ** currencyDecimals(currencyCode);
}
