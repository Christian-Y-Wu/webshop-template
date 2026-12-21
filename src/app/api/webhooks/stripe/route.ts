import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { money, notifyOrder } from '@/lib/order-notify';
import { fromStripeAmount } from '@/lib/stripe-currency';

/* ==========================================================================
   POST /api/webhooks/stripe — a paid order lands in the owner's inbox.

   Stripe calls this after the money is confirmed, whether or not the buyer
   makes it back to the success page. Set it up under Stripe → Developers →
   Webhooks with these two events and put the signing secret in
   STRIPE_WEBHOOK_SECRET:

     checkout.session.completed
     checkout.session.async_payment_succeeded   (SEPA and other slow methods)

   A failed delivery answers 500, which makes Stripe try again later.
   ========================================================================== */

export const dynamic = 'force-dynamic';

const HANDLED = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const apiKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secret || !apiKey) return NextResponse.json({ error: 'not_configured' }, { status: 503 });

  const stripe = new Stripe(apiKey);
  let event: Stripe.Event;
  try {
    // The signature covers the exact bytes, so read text rather than JSON.
    event = stripe.webhooks.constructEvent(await req.text(), req.headers.get('stripe-signature') ?? '', secret);
  } catch {
    return NextResponse.json({ error: 'bad_signature' }, { status: 400 });
  }

  if (!HANDLED.has(event.type)) return NextResponse.json({ received: true });
  const session = event.data.object as Stripe.Checkout.Session;
  // 'completed' also fires for slow methods that haven't paid yet; those come
  // back as async_payment_succeeded.
  if (session.payment_status === 'unpaid') return NextResponse.json({ received: true });

  const currency = session.currency ?? 'usd';
  let items: string[] = [];
  try {
    const { data } = await stripe.checkout.sessions.listLineItems(session.id, { limit: 100 });
    items = data.map(
      (l) => `${l.quantity ?? 1}× ${l.description} — ${money(fromStripeAmount(l.amount_total, currency), currency)}`,
    );
  } catch {
    items = ['See the order in your Stripe dashboard'];
  }

  // Express checkout collects the address on Stripe's page instead of ours.
  const shipping = session.collected_information?.shipping_details;
  const a = shipping?.address;
  const collected = a
    ? [shipping?.name, a.line1, a.line2, [a.postal_code, a.city, a.state].filter(Boolean).join(' '), a.country]
        .filter(Boolean)
        .join(', ')
    : '';

  const result = await notifyOrder({
    reference: session.id.slice(-10).toUpperCase(),
    payment: `Stripe — paid (${session.id})`,
    total: money(fromStripeAmount(session.amount_total ?? 0, currency), currency),
    email: session.customer_details?.email ?? session.customer_email ?? undefined,
    phone: session.metadata?.phone || session.customer_details?.phone || undefined,
    // Stripe's own address wins: ours was typed into a form.
    shipTo: collected || session.metadata?.ship_to,
    note: session.metadata?.note,
    items,
  });

  if (!result.demo && !result.delivered) return NextResponse.json({ error: 'delivery_failed' }, { status: 500 });
  return NextResponse.json({ received: true });
}
