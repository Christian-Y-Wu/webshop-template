import Stripe from 'stripe';
import { countryName } from '@/lib/countries';
import { addressLines } from '@/lib/order/address';
import { deliverOrder } from '@/lib/order/deliver';
import { lineTitle } from '@/lib/order/price-cart';
import { fromMetadata, packSummary, summarize, toMetadata, unpackSummary } from '@/lib/order/summary';
import type { Order } from '@/lib/order/types';
import { fromStripeAmount, toStripeAmount } from '@/lib/stripe-currency';
import { stripeCountries } from './stripe-countries';
import { env, PROVIDER_TIMEOUT_MS, type CheckoutOutcome, type PaymentCheck } from './types';

/* ---- Stripe ---------------------------------------------------------------
   Stripe Checkout: we build the line items and hand off to a hosted page, so
   no card data ever touches this app. The order itself rides along in the
   session's metadata; /api/webhooks/stripe reads it back once it is paid. */

export function stripeClient(): Stripe | null {
  const key = env('STRIPE_SECRET_KEY');
  return key ? new Stripe(key, { timeout: PROVIDER_TIMEOUT_MS, maxNetworkRetries: 1 }) : null;
}

export async function stripeCheckout(order: Order): Promise<CheckoutOutcome> {
  const stripe = stripeClient()!;
  const currency = order.currency.toLowerCase();
  const { totals, customer } = order;

  const item = (name: string, price: number, quantity = 1): Stripe.Checkout.SessionCreateParams.LineItem => ({
    quantity,
    price_data: { currency, unit_amount: toStripeAmount(price, currency), product_data: { name: name.slice(0, 250) } },
  });

  const lineItems = order.lines.map((line) => item(lineTitle(line), line.price, line.quantity));
  if (totals.giftWrap > 0) lineItems.push(item('Gift wrapping', totals.giftWrap));
  if (totals.shipping > 0) lineItems.push(item('Shipping', totals.shipping));
  if (totals.tax > 0 && !totals.taxIncluded) lineItems.push(item('Tax', totals.tax));

  const packed = toMetadata(packSummary(summarize(order, 'Stripe', 'paid')));

  try {
    let discounts: Stripe.Checkout.SessionCreateParams.Discount[] | undefined;
    if (totals.discountCode && totals.discountAmount > 0) {
      // Single-use and short-lived, so a shared session link can't spread it.
      const coupon = await stripe.coupons.create(
        {
          amount_off: toStripeAmount(totals.discountAmount, currency),
          currency,
          duration: 'once',
          max_redemptions: 1,
          redeem_by: Math.floor(Date.now() / 1000) + 25 * 60 * 60,
          name: totals.discountCode.slice(0, 40),
        },
        { idempotencyKey: `coupon-${order.reference}` },
      );
      discounts = [{ coupon: coupon.id }];
    }

    const address = customer.address;
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        line_items: lineItems,
        discounts,
        customer_email: customer.email || undefined,
        ...(order.express && order.method === 'ship'
          ? {
              shipping_address_collection: { allowed_countries: stripeCountries() },
              phone_number_collection: { enabled: true },
            }
          : {}),
        client_reference_id: order.reference,
        metadata: { reference: order.reference, ...(packed ?? {}) },
        payment_intent_data: {
          description: `Order ${order.reference}`,
          metadata: { reference: order.reference },
          ...(address
            ? {
                shipping: {
                  name: address.name,
                  phone: address.phone,
                  address: {
                    line1: address.line1,
                    line2: address.line2,
                    city: address.city,
                    postal_code: address.postalCode,
                    state: address.region,
                    country: address.country,
                  },
                },
              }
            : {}),
        },
        success_url: `${order.origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${order.origin}/checkout?payment=cancelled`,
      },
      { idempotencyKey: `session-${order.reference}` },
    );
    return session.url
      ? { kind: 'redirect', url: session.url, id: session.id }
      : { kind: 'error', message: 'Stripe did not return a checkout URL.' };
  } catch (error) {
    console.error('[stripe] checkout failed:', error instanceof Error ? error.message : 'unknown error');
    return { kind: 'error', message: 'The payment page could not be opened. Please try again in a moment.' };
  }
}

const SESSION_ID = /^cs_(?:test|live)_[A-Za-z0-9]{10,}$/;

export async function checkStripe(sessionId: string): Promise<PaymentCheck> {
  const stripe = stripeClient();
  if (!stripe || !SESSION_ID.test(sessionId)) return { state: 'unknown' };
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const paid = session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
    const currency = (session.currency ?? '').toUpperCase();
    return {
      state: paid ? 'paid' : session.status === 'complete' ? 'pending' : session.status === 'open' ? 'open' : 'failed',
      id: session.id,
      reference: session.client_reference_id ?? undefined,
      total: session.amount_total != null ? fromStripeAmount(session.amount_total, currency) : undefined,
      currency,
      email: session.customer_details?.email ?? undefined,
    };
  } catch {
    return { state: 'unknown' };
  }
}

/**
 * A session has been paid: send the order on, once. Stripe repeats webhooks
 * until it gets a 200 and sometimes after, so the payment itself carries the
 * mark that says the emails have gone.
 */
export async function fulfilStripe(stripe: Stripe, sessionId: string): Promise<'sent' | 'already' | 'unpaid' | 'failed'> {
  const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent'] });
  if (session.payment_status === 'unpaid') return 'unpaid';

  const intent = typeof session.payment_intent === 'object' ? session.payment_intent : null;
  if (intent?.metadata?.order_sent) return 'already';

  const summary = unpackSummary(fromMetadata(session.metadata), 'Stripe', 'paid');
  if (!summary) return 'already'; // Not a payment this checkout made.

  // What Stripe actually charged is the truth, whatever we asked for.
  const currency = (session.currency ?? summary.currency).toUpperCase();
  if (session.amount_total != null) summary.total = fromStripeAmount(session.amount_total, currency);
  summary.currency = currency;
  summary.email = session.customer_details?.email ?? summary.email;

  // A wallet order was packed without a name or address: Stripe asked for them.
  const collected = session.collected_information?.shipping_details;
  if (collected) {
    const a = collected.address;
    summary.address = addressLines(
      {
        name: collected.name,
        line1: a.line1 ?? '',
        line2: a.line2 ?? undefined,
        city: a.city ?? '',
        postalCode: a.postal_code ?? '',
        region: a.state ?? undefined,
        country: a.country ?? '',
      },
      countryName(a.country ?? '', 'en'),
    );
  }
  summary.name ??= collected?.name ?? session.customer_details?.name ?? undefined;
  summary.phone ??= session.customer_details?.phone ?? undefined;

  const { delivered, demo } = await deliverOrder(summary);
  if (!delivered && !demo) return 'failed';
  if (intent) {
    await stripe.paymentIntents.update(intent.id, { metadata: { order_sent: new Date().toISOString() } }).catch(() => {});
  }
  return 'sent';
}
