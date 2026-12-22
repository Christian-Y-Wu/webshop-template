import { siteConfig } from '@/config/site';
import { deliverOrder } from '@/lib/order/deliver';
import { moneyString } from '@/lib/money';
import { packSummary, summarize, unpackSummary } from '@/lib/order/summary';
import type { Order } from '@/lib/order/types';
import { env, PROVIDER_TIMEOUT_MS, type CheckoutOutcome, type PaymentCheck, type PaymentState } from './types';

/* ---- Mollie ---------------------------------------------------------------
   One call, one redirect. Mollie captures automatically once the buyer pays,
   and calls /api/webhooks/mollie with nothing but the payment's id — so the
   route asks Mollie for the payment, and a forged call can't mark anything
   as paid. */

const API = 'https://api.mollie.com/v2/payments';
const PAYMENT_ID = /^tr_[A-Za-z0-9]{6,40}$/;
/** Mollie accepts about a kilobyte of metadata. */
const METADATA_LIMIT = 1000;

interface MolliePayment {
  id?: string;
  status?: string;
  amount?: { value?: string; currency?: string };
  metadata?: { reference?: string; order?: string; sent?: string } | null;
  _links?: { checkout?: { href?: string } };
}

async function mollie(path: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; data: MolliePayment }> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${env('MOLLIE_API_KEY')}`, 'Content-Type': 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
  });
  return { ok: res.ok, status: res.status, data: ((await res.json().catch(() => ({}))) ?? {}) as MolliePayment };
}

/** Mollie refuses a webhook address it can't reach, e.g. localhost. */
function webhookUrl(origin: string): string | undefined {
  const { protocol, hostname } = new URL(origin);
  const local = hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.local');
  return protocol === 'https:' && !local ? `${origin}/api/webhooks/mollie` : undefined;
}

export async function mollieCheckout(order: Order): Promise<CheckoutOutcome> {
  const summary = summarize(order, 'Mollie', 'paid');
  const packed = packSummary(summary);
  const fits = packed.length <= METADATA_LIMIT - 60;
  const currency = order.currency.toUpperCase();

  try {
    const { ok, status, data } = await mollie('', {
      method: 'POST',
      headers: {},
      body: JSON.stringify({
        amount: { currency, value: moneyString(order.totals.total, currency) },
        description: `${siteConfig.name} ${order.reference}`.slice(0, 255),
        redirectUrl: `${order.origin}/checkout/success?provider=mollie`,
        cancelUrl: `${order.origin}/checkout?payment=cancelled`,
        webhookUrl: webhookUrl(order.origin),
        metadata: { reference: order.reference, ...(fits ? { order: packed } : {}) },
      }),
    });

    const url = data._links?.checkout?.href;
    if (!ok || !url) {
      console.error(`[mollie] payment refused: ${status}`);
      return { kind: 'error', message: 'The payment page could not be opened. Please try again in a moment.' };
    }
    // Too big to ride along with the payment: send it to the store now, marked
    // unpaid, and let the webhook follow up with "paid".
    if (!fits) await deliverOrder({ ...summary, status: 'pending' }, { toCustomer: false });
    return { kind: 'redirect', url, id: data.id };
  } catch {
    return { kind: 'error', message: 'Could not reach Mollie. Please try again.' };
  }
}

const STATES: Record<string, PaymentState> = {
  paid: 'paid',
  authorized: 'paid',
  pending: 'pending',
  open: 'open',
  failed: 'failed',
  canceled: 'failed',
  expired: 'failed',
};

export async function checkMollie(paymentId: string): Promise<PaymentCheck> {
  if (!env('MOLLIE_API_KEY') || !PAYMENT_ID.test(paymentId)) return { state: 'unknown' };
  try {
    const { ok, data } = await mollie(`/${paymentId}`);
    if (!ok) return { state: 'unknown' };
    return {
      state: STATES[data.status ?? ''] ?? 'unknown',
      id: data.id,
      reference: data.metadata?.reference,
      total: data.amount?.value ? Number(data.amount.value) : undefined,
      currency: data.amount?.currency,
    };
  } catch {
    return { state: 'unknown' };
  }
}

/** Called by the webhook. Asks Mollie, then sends the order on — once. */
export async function fulfilMollie(paymentId: string): Promise<'sent' | 'already' | 'unpaid' | 'failed'> {
  if (!env('MOLLIE_API_KEY') || !PAYMENT_ID.test(paymentId)) return 'already';
  const { ok, status, data } = await mollie(`/${paymentId}`);
  // Not our payment: say so to Mollie by answering normally, as they ask.
  if (!ok) return status === 404 ? 'already' : 'failed';
  if (STATES[data.status ?? ''] !== 'paid') return 'unpaid';
  if (!data.metadata?.reference || data.metadata.sent) return 'already';

  const total = Number(data.amount?.value ?? 0) || 0;
  const currency = data.amount?.currency ?? siteConfig.defaultCurrency;
  const summary = data.metadata.order ? unpackSummary(data.metadata.order, 'Mollie', 'paid') : null;
  const { delivered, demo } = await deliverOrder(
    summary
      ? { ...summary, total, currency }
      : {
          reference: data.metadata.reference,
          provider: 'Mollie',
          status: 'paid',
          currency,
          lines: [{ title: 'See the order email sent when checkout started', quantity: 1, amount: total }],
          giftWrap: 0,
          discount: 0,
          shipping: 0,
          tax: 0,
          taxIncluded: siteConfig.checkout.pricesIncludeTax,
          total,
          method: 'ship',
          locale: siteConfig.defaultLanguage,
        },
  );
  if (!delivered && !demo) return 'failed';
  await mollie(`/${paymentId}`, {
    method: 'PATCH',
    body: JSON.stringify({ metadata: { ...data.metadata, sent: '1' } }),
  }).catch(() => {});
  return 'sent';
}
