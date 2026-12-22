/* ==========================================================================
   MONEY — how many decimals a currency has, and rounding to them.

   Totals are rounded once, here, so the number on the Pay button, the number
   the payment provider is asked for and the number in the order email are the
   same number. Yen and won have no decimals: 1999.60 JPY is not an amount
   anyone can be charged.
   ========================================================================== */

/** Currencies with no minor unit (Stripe's own list). */
const ZERO_DECIMAL_CURRENCIES = new Set([
  'bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf',
]);

export function isZeroDecimalCurrency(code: string): boolean {
  return ZERO_DECIMAL_CURRENCIES.has(code.toLowerCase());
}

export function currencyDecimals(code: string): 0 | 2 {
  return isZeroDecimalCurrency(code) ? 0 : 2;
}

/** Round to the currency's smallest unit, without 1.005 becoming 1.00. */
export function roundMoney(amount: number, currencyCode: string): number {
  const factor = 10 ** currencyDecimals(currencyCode);
  const rounded = Math.round((amount + Number.EPSILON * Math.sign(amount)) * factor) / factor;
  // Avoid "-0", which formats as "-$0".
  return rounded === 0 ? 0 : rounded;
}

/** "12.34" — or "1234" for yen. What PayPal and Mollie both expect. */
export function moneyString(amount: number, currencyCode: string): string {
  return roundMoney(amount, currencyCode).toFixed(currencyDecimals(currencyCode));
}
