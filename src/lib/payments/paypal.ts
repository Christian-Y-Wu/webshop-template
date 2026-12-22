import { siteConfig } from '@/config/site';
import { deliverOrder } from '@/lib/order/deliver';
import { lineTitle } from '@/lib/order/price-cart';
import { moneyString } from '@/lib/money';
import type { Order, OrderSummary } from '@/lib/order/types';
import { env, PROVIDER_TIMEOUT_MS, type CheckoutOutcome, type PaymentCheck } from './types';

/* ---- PayPal ---------------------------------------------------------------
   Orders v2. We create the order, send the buyer to PayPal to approve it, and
   capture it when they come back through /api/checkout/return — an approved
   order that is never captured takes no money, so the return route matters. */

function apiBase(): string {
  return env('PAYPAL_ENV')?.toLowerCase() === 'live'
    ? 'https://api-m.paypal.com'
    : 'https://api-m.sandbox.paypal.com';
}

async function accessToken(): Promise<string | null> {
  const id = env('PAYPAL_CLIENT_ID');
  const secret = env('PAYPAL_CLIENT_SECRET');
  if (!id || !secret) return null;

  try {
    const res = await fetch(`${apiBase()}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      cache: 'no-store',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access_token?: string };
    return data.access_token ?? null;
  } catch {
    return null;
  }
}

export async function paypalCheckout(order: Order): Promise<CheckoutOutcome> {
  const token = await accessToken();
  if (!token) {
    console.error('[paypal] rejected those credentials: check PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET');
    return { kind: 'error', message: 'PayPal could not be reached. Please try again in a moment.' };
  }

  const { totals, customer } = order;
  const currency = order.currency.toUpperCase();
  const amount = (value: number) => ({ currency_code: currency, value: moneyString(value, currency) });

  const items = order.lines.map((line) => ({
    name: lineTitle(line).slice(0, 127),
    quantity: String(line.quantity),
    unit_amount: amount(line.price),
  }));
  if (totals.giftWrap > 0) items.push({ name: 'Gift wrapping', quantity: '1', unit_amount: amount(totals.giftWrap) });

  const a = customer.address;
  const extras = [customer.phone && `Phone ${customer.phone}`, customer.note].filter(Boolean).join(' · ');

  try {
    const res = await fetch(`${apiBase()}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'PayPal-Request-Id': order.reference,
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [
          {
            custom_id: `${order.reference}|${order.method}|${order.locale}|${totals.taxIncluded ? 1 : 0}`.slice(0, 127),
            invoice_id: order.reference,
            ...(extras ? { description: extras.replace(/\s+/g, ' ').slice(0, 127) } : {}),
            // PayPal checks that the parts add up to the total, to the cent.
            // Tax that is already in the prices is not a part of its own.
            amount: {
              ...amount(totals.total),
              breakdown: {
                item_total: amount(totals.subtotal),
                shipping: amount(totals.shipping),
                tax_total: amount(totals.taxIncluded ? 0 : totals.tax),
                discount: amount(totals.discountAmount),
              },
            },
            items,
            ...(a
              ? {
                  shipping: {
                    name: { full_name: a.name.slice(0, 300) },
                    address: {
                      address_line_1: a.line1,
                      ...(a.line2 ? { address_line_2: a.line2 } : {}),
                      admin_area_2: a.city.slice(0, 120),
                      ...(a.region ? { admin_area_1: a.region } : {}),
                      postal_code: a.postalCode,
                      country_code: a.country,
                    },
                  },
                }
              : {}),
          },
        ],
        payer: { email_address: customer.email },
        application_context: {
          brand_name: siteConfig.name.slice(0, 127),
          user_action: 'PAY_NOW',
          // The address was given and priced here; it can't change on the way.
          shipping_preference: a ? 'SET_PROVIDED_ADDRESS' : 'NO_SHIPPING',
          return_url: `${order.origin}/api/checkout/return?provider=paypal`,
          cancel_url: `${order.origin}/checkout?payment=cancelled`,
        },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });

    const data = (await res.json()) as { id?: string; name?: string; links?: { rel: string; href: string }[] };
    const approve = data.links?.find((l) => l.rel === 'approve' || l.rel === 'payer-action');
    if (!res.ok || !approve) {
      console.error(`[paypal] order refused: ${res.status} ${data.name ?? ''}`);
      return { kind: 'error', message: 'PayPal could not create that order. Please check the address and try again.' };
    }
    return { kind: 'redirect', url: approve.href, id: data.id };
  } catch {
    return { kind: 'error', message: 'Could not reach PayPal. Please try again.' };
  }
}

/* ---- Coming back ---------------------------------------------------------- */

const ORDER_ID = /^[A-Z0-9]{10,32}$/;

interface PaypalMoney {
  value?: string;
  currency_code?: string;
}
interface PaypalOrder {
  id?: string;
  status?: string;
  payer?: { email_address?: string };
  purchase_units?: {
    custom_id?: string;
    description?: string;
    amount?: PaypalMoney & { breakdown?: Record<string, PaypalMoney | undefined> };
    items?: { name?: string; quantity?: string; unit_amount?: PaypalMoney }[];
    shipping?: {
      name?: { full_name?: string };
      address?: Record<string, string | undefined>;
    };
    payments?: { captures?: { status?: string }[] };
  }[];
}

/**
 * Whether the money arrived. The order says COMPLETED even while its capture
 * is under review, or was declined.
 */
export function captureState(order: PaypalOrder | null): 'paid' | 'pending' | 'failed' {
  if (order?.status !== 'COMPLETED') return 'failed';
  const captures = order.purchase_units?.flatMap((u) => u.payments?.captures ?? []) ?? [];
  if (captures.length === 0) return 'pending';
  if (captures.some((c) => c.status === 'DECLINED' || c.status === 'FAILED')) return 'failed';
  return captures.some((c) => c.status === 'PENDING') ? 'pending' : 'paid';
}

async function getOrder(id: string, token: string): Promise<PaypalOrder | null> {
  try {
    const res = await fetch(`${apiBase()}/v2/checkout/orders/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    return res.ok ? ((await res.json()) as PaypalOrder) : null;
  } catch {
    return null;
  }
}

function toSummary(order: PaypalOrder): OrderSummary | null {
  const unit = order.purchase_units?.[0];
  const [reference, method, locale, included] = (unit?.custom_id ?? '').split('|');
  if (!unit || !reference) return null;
  const value = (money?: PaypalMoney) => Number(money?.value ?? 0) || 0;
  const { breakdown } = unit.amount ?? {};
  const a = unit.shipping?.address;
  const total = value(unit.amount);
  const tax = value(breakdown?.tax_total);
  const rate = siteConfig.checkout.taxRatePercent / 100;
  return {
    reference,
    provider: 'PayPal',
    status: 'paid',
    currency: unit.amount?.currency_code ?? siteConfig.defaultCurrency,
    lines: (unit.items ?? []).map((i) => ({
      title: i.name ?? 'Item',
      quantity: Number(i.quantity ?? 1) || 1,
      amount: value(i.unit_amount) * (Number(i.quantity ?? 1) || 1),
    })),
    giftWrap: 0, // Listed as an item of its own.
    discount: value(breakdown?.discount),
    shipping: value(breakdown?.shipping),
    tax: included === '1' ? total * (rate / (1 + rate)) : tax,
    taxIncluded: included === '1',
    total,
    method: method === 'pickup' || method === 'digital' ? method : 'ship',
    email: order.payer?.email_address,
    name: unit.shipping?.name?.full_name,
    note: unit.description,
    address: a
      ? [
          unit.shipping?.name?.full_name,
          a.address_line_1,
          a.address_line_2,
          [a.postal_code, a.admin_area_2].filter(Boolean).join(' '),
          a.admin_area_1,
          a.country_code,
        ].filter((l): l is string => Boolean(l))
      : undefined,
    locale: locale || siteConfig.defaultLanguage,
  };
}

/**
 * Take the money for an approved order, and pass the order on. A buyer who
 * refreshes the return page finds it already captured: that is a success, and
 * no second email.
 */
export async function capturePaypal(orderId: string): Promise<'paid' | 'pending' | 'failed'> {
  if (!ORDER_ID.test(orderId)) return 'failed';
  const token = await accessToken();
  if (!token) return 'failed';

  try {
    const res = await fetch(`${apiBase()}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'PayPal-Request-Id': `capture-${orderId}`,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => null)) as (PaypalOrder & { details?: { issue?: string }[] }) | null;

    if (res.status === 422 && data?.details?.some((d) => d.issue === 'ORDER_ALREADY_CAPTURED')) {
      return captureState(await getOrder(orderId, token));
    }
    if (!res.ok || data?.status !== 'COMPLETED') {
      console.error(`[paypal] capture failed for ${orderId}: ${res.status}`);
      return 'failed';
    }
    const state = captureState(data);
    if (state === 'failed') return 'failed';

    const full = await getOrder(orderId, token);
    const summary = full && toSummary(full);
    if (summary) await deliverOrder({ ...summary, status: state });
    return state;
  } catch {
    return 'failed';
  }
}

export async function checkPaypal(orderId: string): Promise<PaymentCheck> {
  if (!ORDER_ID.test(orderId)) return { state: 'unknown' };
  const token = await accessToken();
  const order = token ? await getOrder(orderId, token) : null;
  if (!order) return { state: 'unknown' };
  const summary = toSummary(order);
  return {
    state: order.status === 'COMPLETED' ? captureState(order) : order.status === 'VOIDED' ? 'failed' : 'open',
    id: order.id,
    reference: summary?.reference,
    total: summary?.total,
    currency: summary?.currency,
    email: summary?.email,
  };
}
