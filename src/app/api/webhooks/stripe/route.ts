import { NextRequest, NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { fulfilStripe, stripeClient } from '@/lib/payments/stripe';
import { WEBHOOK_LIMIT, rateLimit } from '@/lib/rate-limit';
import { readText } from '@/lib/security/request';

/* ==========================================================================
   POST /api/webhooks/stripe — "this checkout was paid".

   Without it, an order only exists in the Stripe dashboard. With it, the order
   email goes out the moment the money is in — even when the buyer closes the
   tab before the thank-you page.

   Set up: Stripe → Developers → Webhooks → add endpoint
   https://your-store.com/api/webhooks/stripe with the events
   checkout.session.completed and checkout.session.async_payment_succeeded,
   then put its signing secret in STRIPE_WEBHOOK_SECRET.

   Every call is checked against that secret, over the raw body, and Stripe's
   library refuses signatures more than five minutes old. No secret, no route.
   ========================================================================== */

export const dynamic = 'force-dynamic';

const MAX_EVENT = 512 * 1024;

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const stripe = stripeClient();
  if (!secret || !stripe) return NextResponse.json({ error: 'not_configured' }, { status: 404 });
  if (!rateLimit(WEBHOOK_LIMIT, req).ok) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  const signature = req.headers.get('stripe-signature');
  const raw = await readText(req, MAX_EVENT);
  if (!signature || !raw) return NextResponse.json({ error: 'bad_request' }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(raw, signature, secret);
  } catch {
    return NextResponse.json({ error: 'bad_signature' }, { status: 400 });
  }

  if (event.type !== 'checkout.session.completed' && event.type !== 'checkout.session.async_payment_succeeded') {
    return NextResponse.json({ received: true });
  }

  try {
    const result = await fulfilStripe(stripe, event.data.object.id);
    // Anything but 2xx makes Stripe try again, which is what we want when the
    // email provider was down.
    if (result === 'failed') return NextResponse.json({ error: 'delivery_failed' }, { status: 500 });
    return NextResponse.json({ received: true, result });
  } catch (error) {
    console.error('[webhook/stripe]', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
