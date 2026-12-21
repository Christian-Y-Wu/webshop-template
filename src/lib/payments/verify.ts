import Stripe from 'stripe';
import { siteConfig } from '@/config/site';
import { fromStripeAmount } from '@/lib/stripe-currency';
import { paypalAccessToken, paypalApiBase, paypalCaptureState } from '@/lib/payments';

/* ==========================================================================
   VERIFY — ask the provider whether an order was really paid.

   /checkout/success is a public URL: anyone can open it, and Mollie sends
   buyers there after a failed payment too. So the page never says "confirmed"
   on the strength of the URL alone.
   ========================================================================== */

export interface PaymentStatus {
  /** 'unknown' = no usable reference, or the provider couldn't be asked. */
  state: 'paid' | 'pending' | 'failed' | 'unknown';
  id?: string;
  total?: number;
  email?: string;
}

const UNKNOWN: PaymentStatus = { state: 'unknown' };

async function verifyStripe(id: string): Promise<PaymentStatus> {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return UNKNOWN;
  const session = await new Stripe(key).checkout.sessions.retrieve(id);
  const paid = session.payment_status === 'paid' || session.payment_status === 'no_payment_required';
  return {
    // 'complete' but unpaid is a delayed method such as SEPA debit.
    state: paid ? 'paid' : session.status === 'complete' ? 'pending' : 'failed',
    id: session.id,
    total:
      session.amount_total != null
        ? fromStripeAmount(session.amount_total, session.currency ?? siteConfig.defaultCurrency)
        : undefined,
    email: session.customer_details?.email ?? undefined,
  };
}

async function verifyMollie(id: string): Promise<PaymentStatus> {
  const key = process.env.MOLLIE_API_KEY?.trim();
  if (!key) return UNKNOWN;
  const res = await fetch(`https://api.mollie.com/v2/payments/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${key}` },
    cache: 'no-store',
  });
  if (!res.ok) return UNKNOWN;
  const data = (await res.json()) as { id: string; status: string; amount?: { value: string } };
  const state =
    data.status === 'paid' || data.status === 'authorized'
      ? 'paid'
      : data.status === 'open' || data.status === 'pending'
        ? 'pending'
        : 'failed';
  return { state, id: data.id, total: data.amount ? Number(data.amount.value) : undefined };
}

async function verifyPaypal(id: string): Promise<PaymentStatus> {
  const token = await paypalAccessToken();
  if (!token) return UNKNOWN;
  const res = await fetch(`${paypalApiBase()}/v2/checkout/orders/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) return UNKNOWN;
  const data = (await res.json()) as {
    id: string;
    status: string;
    payer?: { email_address?: string };
    purchase_units?: { amount?: { value?: string }; payments?: { captures?: { status?: string }[] } }[];
  };
  const value = data.purchase_units?.[0]?.amount?.value;
  return {
    state: paypalCaptureState(data),
    id: data.id,
    total: value ? Number(value) : undefined,
    email: data.payer?.email_address,
  };
}

type Param = string | string[] | undefined;
const one = (v: Param) => (typeof v === 'string' && /^[\w-]{6,255}$/.test(v) ? v : undefined);

export async function verifyPayment(params: {
  session_id?: Param;
  payment?: Param;
  order?: Param;
}): Promise<PaymentStatus> {
  try {
    const stripe = one(params.session_id);
    if (stripe) return await verifyStripe(stripe);
    const mollie = one(params.payment);
    if (mollie) return await verifyMollie(mollie);
    const paypal = one(params.order);
    if (paypal) return await verifyPaypal(paypal);
  } catch {
    // Provider unreachable, or an id it has never heard of.
  }
  return UNKNOWN;
}
