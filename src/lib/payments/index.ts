import { siteConfig } from '@/config/site';
import { PAYMENT_PROVIDER_CATALOG, type PaymentProvider } from '@/config/settings-schema';
import { deliverOrder } from '@/lib/order/deliver';
import { summarize } from '@/lib/order/summary';
import { isHttpsUrl } from '@/lib/security/urls';
import { checkMollie, mollieCheckout } from './mollie';
import { checkPaypal, paypalCheckout } from './paypal';
import { checkStripe, stripeCheckout } from './stripe';
import { env, type CheckoutOutcome, type Order, type PaymentCheck } from './types';

export type { CheckoutOutcome, Order, PaymentCheck, PaymentState } from './types';

/* ==========================================================================
   PAYMENTS — one contract, many providers.

   Switching how the store takes money is a SETTING (Admin Studio → Payments &
   checkout), not a code change. Every provider implements the same contract,
   so the checkout page and the API route never learn a provider's name:

     buyer clicks Pay → POST /api/checkout → startCheckout(order)
                                              → { kind: 'redirect', url }   hosted checkout / payment link
                                              → { kind: 'placed', reference } invoice & bank transfer
                                              → { kind: 'unavailable', ... }  demo mode or missing keys

   Adding a provider is one entry in PAYMENT_PROVIDER_CATALOG (the studio picks
   it up automatically, including its env-var status) plus one file here.
   Nothing else in the app has to change.

   Three rules every provider follows:
     · Charges are always in siteConfig.defaultCurrency. The multi-currency
       `rate` values are illustrative display-only conversions and must never
       move real money.
     · Prices, shipping, tax and discounts come from the server (see
       src/lib/order/price-cart.ts and order-totals.ts), never from the browser.
     · "Paid" is something the provider says when we ask it — not something a
       visitor can claim by opening the thank-you page.
   ========================================================================== */

/** Which of a provider's env vars are still missing. Drives the studio status. */
export function missingEnvVars(provider: PaymentProvider): string[] {
  const entry = PAYMENT_PROVIDER_CATALOG.find((p) => p.value === provider);
  return (entry?.envVars ?? []).filter((name) => !env(name));
}

/** True when the configured provider could actually take a payment right now. */
export function paymentsReady(): boolean {
  const { provider, paymentLinkUrl } = siteConfig.checkout;
  if (provider === 'demo') return false;
  if (provider === 'paymentLink') return isHttpsUrl(paymentLinkUrl.trim());
  return missingEnvVars(provider).length === 0;
}

/* ---- Payment link ---------------------------------------------------------
   The escape hatch: any hosted checkout you already have (a Stripe or PayPal
   payment link, Gumroad, Payhip, Ko-fi, a Shopify buy button). No keys, no
   API — the buyer is simply sent there. That page doesn't know what was in the
   cart, so the order is mailed to the store first, marked "check the payment". */

async function paymentLinkCheckout(order: Order): Promise<CheckoutOutcome> {
  const link = siteConfig.checkout.paymentLinkUrl.trim();
  if (!isHttpsUrl(link)) {
    return { kind: 'unavailable', reason: 'not_configured', provider: 'paymentLink', missing: ['checkout link'] };
  }
  await deliverOrder(summarize(order, 'Payment link', 'external'), { toCustomer: false });

  const url = new URL(link);
  if (url.hostname === 'buy.stripe.com') {
    url.searchParams.set('client_reference_id', order.reference);
    url.searchParams.set('prefilled_email', order.customer.email);
  }
  return { kind: 'redirect', url: url.href };
}

/* ---- Invoice / bank transfer ----------------------------------------------
   Take the order now, get paid out of band. The order is delivered through the
   same notification channels as the contact form (email via Resend and/or your
   webhook), so it lands somewhere a human will see it. */

async function invoiceCheckout(order: Order, provider = 'Invoice'): Promise<CheckoutOutcome> {
  const free = order.totals.total === 0;
  const result = await deliverOrder(summarize(order, free ? 'Nothing to pay' : provider, free ? 'paid' : 'due'));
  if (!result.delivered && !result.demo) {
    return { kind: 'error', message: `We couldn’t register your order just now. Please try again, or write to ${siteConfig.email}.` };
  }
  return {
    kind: 'placed',
    reference: order.reference,
    instructions: free ? '' : siteConfig.checkout.instructions,
    delivered: result.delivered,
  };
}

/* ---- Entry points --------------------------------------------------------- */

/**
 * Start checkout with whichever provider the store has configured. Never
 * throws: every failure comes back as a typed outcome the UI can explain.
 */
export async function startCheckout(order: Order): Promise<CheckoutOutcome> {
  const provider = siteConfig.checkout.provider;

  if (provider === 'demo') {
    return { kind: 'unavailable', reason: 'demo', provider, missing: [] };
  }

  const missing = missingEnvVars(provider);
  if (missing.length > 0) {
    return { kind: 'unavailable', reason: 'not_configured', provider, missing };
  }

  // A 100% code or a free product: no provider will charge zero, and none has to.
  if (order.totals.total === 0) return invoiceCheckout(order);

  switch (provider) {
    case 'stripe':
      return stripeCheckout(order);
    case 'paypal':
      return paypalCheckout(order);
    case 'mollie':
      return mollieCheckout(order);
    case 'paymentLink':
      return paymentLinkCheckout(order);
    case 'invoice':
      return invoiceCheckout(order);
    default:
      return { kind: 'unavailable', reason: 'not_configured', provider, missing: [] };
  }
}

/** Ask the provider how a payment went. Used by the thank-you page. */
export async function checkPayment(provider: string, id: string): Promise<PaymentCheck> {
  switch (provider) {
    case 'stripe':
      return checkStripe(id);
    case 'paypal':
      return checkPaypal(id);
    case 'mollie':
      return checkMollie(id);
    default:
      return { state: 'unknown' };
  }
}
