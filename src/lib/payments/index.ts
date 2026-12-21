import Stripe from 'stripe';
import { siteConfig } from '@/config/site';
import { PAYMENT_PROVIDER_CATALOG, type PaymentProvider } from '@/config/settings-schema';
import { addressLines, fullName, shippingCountries, type CustomerDetails } from '@/lib/customer';
import { formatAmount } from '@/lib/money';
import { money, notifyOrder } from '@/lib/order-notify';
import type { PricedLine } from '@/lib/pricing';
import { toStripeAmount } from '@/lib/stripe-currency';

/* ==========================================================================
   PAYMENTS — one contract, many providers.

   Switching how the store takes money is a SETTING (Admin Studio → Payments &
   checkout), not a code change. Every provider below implements the same
   `startCheckout` contract, so the checkout page and the API route never learn
   a provider's name:

     buyer clicks Pay → POST /api/checkout → startCheckout(order)
                                              → { kind: 'redirect', url }   hosted checkout / payment link
                                              → { kind: 'placed', reference } invoice & bank transfer
                                              → { kind: 'unavailable', ... }  demo mode or missing keys

   Adding a provider is one entry in PAYMENT_PROVIDER_CATALOG (the studio picks
   it up automatically, including its env-var status) plus one function here.
   Nothing else in the app has to change.

   Three rules every provider follows:
     · Charges are always in siteConfig.defaultCurrency. The multi-currency
       `rate` values are illustrative display-only conversions and must never
       move real money.
     · Discount codes are re-validated server-side before they reach the
       provider (see the route), so a tampered request can't invent one.
     · The delivery address travels with the payment, so an order in the
       provider's dashboard can be shipped without asking the buyer again.
   ========================================================================== */

export type OrderLine = PricedLine;

export interface Order {
  lines: OrderLine[];
  /** Sum of the lines, before shipping/tax/discount. */
  subtotal: number;
  shipping: number;
  tax: number;
  /** Prices already contain `tax` — providers must not add it again. */
  taxIncluded: boolean;
  /** Absolute amount off, already validated against siteConfig.discountCodes. */
  discountAmount: number;
  discountCode?: string;
  total: number;
  customer: CustomerDetails;
  /** False when everything in the cart is digital. */
  needsShipping: boolean;
  /** Wallet checkout: the provider's page collects contact and address. */
  express?: boolean;
  /** Scheme + host of the store, for building return URLs. */
  origin: string;
}

export type CheckoutOutcome =
  /** Send the buyer here to pay. */
  | { kind: 'redirect'; url: string }
  /** Order accepted, payment happens out of band (invoice / bank transfer). */
  | { kind: 'placed'; reference: string; instructions: string; delivered: boolean }
  /** Nothing to redirect to: demo mode, or the provider isn't configured yet. */
  | { kind: 'unavailable'; reason: 'demo' | 'not_configured'; provider: PaymentProvider; missing: string[] }
  /** The provider was reached and said no. */
  | { kind: 'error'; message: string };

function env(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
}

/** Which of a provider's env vars are still missing. Drives the studio status. */
export function missingEnvVars(provider: PaymentProvider): string[] {
  const entry = PAYMENT_PROVIDER_CATALOG.find((p) => p.value === provider);
  return (entry?.envVars ?? []).filter((name) => !env(name));
}

/** True when the configured provider could actually take a payment right now. */
export function paymentsReady(): boolean {
  const { provider, paymentLinkUrl } = siteConfig.checkout;
  if (provider === 'demo') return false;
  if (provider === 'paymentLink') return Boolean(paymentLinkUrl.trim());
  return missingEnvVars(provider).length === 0;
}

const decimal = (amount: number) => formatAmount(amount, siteConfig.defaultCurrency);

/** Tax that has to be added as its own row (zero when prices include it). */
const addedTax = (order: Order) => (order.taxIncluded ? 0 : order.tax);

const shipTo = (order: Order) =>
  order.needsShipping && order.customer.address ? addressLines(order.customer).join(', ') : '';

const itemSummary = (order: Order) => order.lines.map((l) => `${l.quantity}× ${l.title}`).join(', ');

/** Human-readable order reference for offline payment. */
function orderReference(): string {
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const noise = crypto.randomUUID().slice(0, 6).toUpperCase();
  return `${stamp}-${noise}`;
}

/* ---- Stripe ---------------------------------------------------------------
   Stripe Checkout: we build the line items and hand off to a hosted page, so
   no card data ever touches this app. */

async function stripeCheckout(order: Order): Promise<CheckoutOutcome> {
  const secretKey = env('STRIPE_SECRET_KEY')!;
  const currency = siteConfig.defaultCurrency.toLowerCase();
  const amount = (value: number) => toStripeAmount(value, currency);
  const stripe = new Stripe(secretKey);

  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = order.lines.map((line) => ({
    quantity: line.quantity,
    price_data: {
      currency,
      unit_amount: amount(line.price),
      product_data: { name: line.title },
    },
  }));

  if (order.shipping > 0) {
    lineItems.push({
      quantity: 1,
      price_data: { currency, unit_amount: amount(order.shipping), product_data: { name: 'Shipping' } },
    });
  }
  if (addedTax(order) > 0) {
    lineItems.push({
      quantity: 1,
      price_data: { currency, unit_amount: amount(order.tax), product_data: { name: 'Estimated tax' } },
    });
  }

  const { customer } = order;
  try {
    let discounts: Stripe.Checkout.SessionCreateParams.Discount[] | undefined;
    if (order.discountCode && order.discountAmount > 0) {
      const coupon = await stripe.coupons.create({
        amount_off: amount(order.discountAmount),
        currency,
        duration: 'once',
        max_redemptions: 1,
        name: order.discountCode.slice(0, 40),
      });
      discounts = [{ coupon: coupon.id }];
    }

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: lineItems,
      discounts,
      customer_email: customer.email || undefined,
      // Read back by /api/webhooks/stripe for the order email. Stripe caps
      // each value at 500 characters.
      metadata: {
        ship_to: order.express ? '' : shipTo(order).slice(0, 500),
        phone: customer.phone,
        note: customer.note.slice(0, 500),
        discount_code: order.discountCode ?? '',
      },
      ...(order.needsShipping && order.express
        ? {
            shipping_address_collection: {
              allowed_countries:
                shippingCountries() as Stripe.Checkout.SessionCreateParams.ShippingAddressCollection.AllowedCountry[],
            },
          }
        : {}),
      ...(order.needsShipping && !order.express
        ? {
            payment_intent_data: {
              shipping: {
                name: fullName(customer),
                phone: customer.phone || undefined,
                address: {
                  line1: customer.address,
                  line2: customer.address2 || undefined,
                  city: customer.city,
                  state: customer.region || undefined,
                  postal_code: customer.postalCode || undefined,
                  country: customer.country,
                },
              },
            },
          }
        : {}),
      success_url: `${order.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${order.origin}/checkout`,
    });
    return session.url
      ? { kind: 'redirect', url: session.url }
      : { kind: 'error', message: 'Stripe did not return a checkout URL.' };
  } catch (err) {
    console.error('[stripe] checkout failed:', err instanceof Error ? err.message : err);
    return { kind: 'error', message: 'We couldn’t start the payment. Please try again in a moment.' };
  }
}

/* ---- PayPal ---------------------------------------------------------------
   Orders v2. We create the order, send the buyer to PayPal to approve it, and
   capture it when they come back through /api/checkout/return — an approved
   order that is never captured takes no money, so the return route matters. */

export function paypalApiBase(): string {
  return env('PAYPAL_ENV')?.toLowerCase() === 'live'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
}

export async function paypalAccessToken(): Promise<string | null> {
  const id = env('PAYPAL_CLIENT_ID');
  const secret = env('PAYPAL_CLIENT_SECRET');
  if (!id || !secret) return null;

  try {
    const res = await fetch(`${paypalApiBase()}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string };
    return data.access_token ?? null;
  } catch {
    return null;
  }
}

export interface PaypalCaptures {
  status?: string;
  purchase_units?: { payments?: { captures?: { status?: string }[] } }[];
}

/** Whether the money arrived. An order's own status says COMPLETED even when
 *  its capture is still under review or was declined. */
export function paypalCaptureState(order: PaypalCaptures | null): 'paid' | 'pending' | 'failed' {
  if (order?.status !== 'COMPLETED') return 'failed';
  const captures = order.purchase_units?.flatMap((u) => u.payments?.captures ?? []) ?? [];
  if (captures.length === 0) return 'pending';
  if (captures.some((c) => c.status === 'DECLINED' || c.status === 'FAILED')) return 'failed';
  return captures.some((c) => c.status === 'PENDING') ? 'pending' : 'paid';
}

async function paypalCheckout(order: Order): Promise<CheckoutOutcome> {
  const token = await paypalAccessToken();
  if (!token) {
    return { kind: 'error', message: 'PayPal rejected those credentials. Check PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET.' };
  }

  const currency = siteConfig.defaultCurrency.toUpperCase();
  // PayPal validates the breakdown against the item total to the cent, so send
  // the lines and let the discount ride as its own negative field.
  const itemTotal = order.lines.reduce((sum, l) => sum + l.price * l.quantity, 0);

  try {
    const res = await fetch(`${paypalApiBase()}/v2/checkout/orders`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            amount: {
              currency_code: currency,
              value: decimal(order.total),
              breakdown: {
                item_total: { currency_code: currency, value: decimal(itemTotal) },
                shipping: { currency_code: currency, value: decimal(order.shipping) },
                tax_total: { currency_code: currency, value: decimal(addedTax(order)) },
                discount: { currency_code: currency, value: decimal(order.discountAmount) },
              },
            },
            items: order.lines.map((line) => ({
              name: line.title.slice(0, 127),
              quantity: String(line.quantity),
              unit_amount: { currency_code: currency, value: decimal(line.price) },
            })),
            // Up to 127 characters, echoed back on capture.
            ...(order.customer.note ? { custom_id: order.customer.note.replace(/\s+/g, ' ').slice(0, 127) } : {}),
            ...(order.needsShipping
              ? {
                  shipping: {
                    name: { full_name: fullName(order.customer) },
                    address: {
                      address_line_1: order.customer.address,
                      address_line_2: order.customer.address2 || undefined,
                      admin_area_2: order.customer.city,
                      admin_area_1: order.customer.region || undefined,
                      postal_code: order.customer.postalCode || undefined,
                      country_code: order.customer.country,
                    },
                  },
                }
              : {}),
          },
        ],
        application_context: {
          brand_name: siteConfig.name.slice(0, 127),
          user_action: 'PAY_NOW',
          shipping_preference: order.needsShipping ? 'SET_PROVIDED_ADDRESS' : 'NO_SHIPPING',
          return_url: `${order.origin}/api/checkout/return?provider=paypal`,
          cancel_url: `${order.origin}/checkout`,
        },
      }),
      cache: 'no-store',
    });

    const data = (await res.json()) as { links?: { rel: string; href: string }[] };
    const approve = data.links?.find((l) => l.rel === 'approve' || l.rel === 'payer-action');
    if (!res.ok || !approve) {
      return { kind: 'error', message: 'PayPal could not create that order.' };
    }
    return { kind: 'redirect', url: approve.href };
  } catch {
    return { kind: 'error', message: 'Could not reach PayPal. Please try again.' };
  }
}

/* ---- Mollie ---------------------------------------------------------------
   Mollie captures automatically once the buyer pays, but it sends *everyone*
   back to the same redirectUrl — paid, cancelled or failed. The payment id is
   therefore added to that URL right after creation, so the success page can ask
   Mollie what actually happened instead of assuming the best. */

async function mollieCheckout(order: Order): Promise<CheckoutOutcome> {
  const apiKey = env('MOLLIE_API_KEY')!;
  const description = `${siteConfig.name} order — ${itemSummary(order)}`.slice(0, 255);
  const headers = { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' };

  try {
    const res = await fetch('https://api.mollie.com/v2/payments', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        amount: { currency: siteConfig.defaultCurrency.toUpperCase(), value: decimal(order.total) },
        description,
        redirectUrl: `${order.origin}/checkout/success`,
        cancelUrl: `${order.origin}/checkout`,
        // Mollie refuses webhook URLs it can't reach, localhost included.
        ...(order.origin.startsWith('https://')
          ? { webhookUrl: `${order.origin}/api/webhooks/mollie` }
          : {}),
        // Capped at 1 kB in total by Mollie.
        metadata: {
          email: order.customer.email,
          phone: order.customer.phone,
          items: itemSummary(order).slice(0, 320),
          shipTo: shipTo(order).slice(0, 260),
          note: order.customer.note.slice(0, 120),
          discountCode: order.discountCode ?? '',
        },
      }),
      cache: 'no-store',
    });

    const data = (await res.json()) as { id?: string; _links?: { checkout?: { href?: string } } };
    const url = data._links?.checkout?.href;
    if (!res.ok || !url) {
      return { kind: 'error', message: 'Mollie could not create that payment. Check MOLLIE_API_KEY.' };
    }
    if (data.id) {
      // Best effort: without it the success page says "we're checking" rather
      // than claiming a payment it can't see.
      await fetch(`https://api.mollie.com/v2/payments/${encodeURIComponent(data.id)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ redirectUrl: `${order.origin}/checkout/success?payment=${data.id}` }),
        cache: 'no-store',
      }).catch(() => undefined);
    }
    return { kind: 'redirect', url };
  } catch {
    return { kind: 'error', message: 'Could not reach Mollie. Please try again.' };
  }
}

/* ---- Payment link ---------------------------------------------------------
   The escape hatch: any hosted checkout you already have (a Stripe or PayPal
   payment link, Gumroad, Payhip, Ko-fi, a Shopify buy button). No keys, no
   API — the buyer is simply sent there. Totals can't be passed along, so this
   suits a single-product store or a fixed-price offer. */

function paymentLinkCheckout(): CheckoutOutcome {
  const url = siteConfig.checkout.paymentLinkUrl.trim();
  if (!url.startsWith('https://')) {
    return { kind: 'unavailable', reason: 'not_configured', provider: 'paymentLink', missing: ['checkout link'] };
  }
  return { kind: 'redirect', url };
}

/* ---- Invoice / bank transfer ----------------------------------------------
   Take the order now, get paid out of band. The order is delivered through the
   same notification channels as the contact form (email via Resend and/or your
   webhook), so it lands somewhere a human will see it. */

async function invoiceCheckout(order: Order, free = false): Promise<CheckoutOutcome> {
  const reference = orderReference();

  const result = await notifyOrder({
    reference,
    payment: free ? 'Nothing to pay (fully discounted)' : 'Bank transfer / invoice — not paid yet',
    total: money(order.total),
    email: order.customer.email,
    phone: order.customer.phone,
    shipTo: shipTo(order),
    note: order.customer.note,
    items: order.lines.map((l) => `${l.quantity}× ${l.title} — ${money(l.price * l.quantity)}`),
    breakdown: [
      { label: 'Subtotal', value: money(order.subtotal) },
      ...(order.discountAmount > 0
        ? [{ label: 'Discount', value: `${order.discountCode ?? 'code'} −${money(order.discountAmount)}` }]
        : []),
      { label: 'Shipping', value: money(order.shipping) },
      ...(order.tax > 0
        ? [{ label: order.taxIncluded ? 'Of which tax' : 'Tax', value: money(order.tax) }]
        : []),
    ],
  });

  // A channel is configured but nothing got through: the owner never saw this
  // order, so don't tell the buyer it was placed.
  if (!result.demo && !result.delivered) {
    return { kind: 'error', message: 'We couldn’t register your order just now. Please try again in a moment.' };
  }

  return {
    kind: 'placed',
    reference,
    instructions: free ? '' : siteConfig.checkout.instructions,
    delivered: result.delivered,
  };
}

/* ---- Entry point ---------------------------------------------------------- */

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

  // A 100%-off order has nothing to charge, and providers refuse a zero total.
  if (order.total <= 0 && provider !== 'paymentLink') return invoiceCheckout(order, true);

  switch (provider) {
    case 'stripe':
      return stripeCheckout(order);
    case 'paypal':
      return paypalCheckout(order);
    case 'mollie':
      return mollieCheckout(order);
    case 'paymentLink':
      return paymentLinkCheckout();
    case 'invoice':
      return invoiceCheckout(order);
    default:
      return { kind: 'unavailable', reason: 'not_configured', provider, missing: [] };
  }
}
