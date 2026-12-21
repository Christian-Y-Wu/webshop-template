import { isZeroDecimalCurrency } from '@/lib/stripe-currency';

/** A plain "12.34" (or "1200" for yen) — the format PayPal and Mollie expect. */
export function formatAmount(amount: number, currency: string): string {
  return amount.toFixed(isZeroDecimalCurrency(currency) ? 0 : 2);
}
