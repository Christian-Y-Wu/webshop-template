import { NextRequest, NextResponse } from 'next/server';
import { MOLLIE_WEBHOOK_LIMIT, rateLimitById } from '@/lib/rate-limit';
import { notifyOrder } from '@/lib/order-notify';

/* ==========================================================================
   POST /api/webhooks/mollie — a paid order lands in the owner's inbox.

   Mollie sends only a payment id, unsigned, and expects us to look it up. That
   is also what makes it safe: a forged call can name an id, but everything in
   the email comes from Mollie's API. The URL is registered automatically with
   each payment; there is nothing to configure.
   ========================================================================== */

export const dynamic = 'force-dynamic';

interface MolliePayment {
  id: string;
  status: string;
  amount: { value: string; currency: string };
  amountRefunded?: { value: string };
  amountChargedBack?: { value: string };
  metadata?: Record<string, string> | null;
}

export async function POST(req: NextRequest) {
  const key = process.env.MOLLIE_API_KEY?.trim();
  if (!key) return NextResponse.json({ error: 'not_configured' }, { status: 503 });

  const id = new URLSearchParams(await req.text()).get('id') ?? '';
  // Always 200 for ids that aren't ours, so probing teaches nothing.
  if (!/^tr_\w{4,64}$/.test(id)) return NextResponse.json({ received: true });

  // A buyer can see their own payment id, so repeated calls have to be cheap.
  // 429 makes Mollie try again later, so a genuine call isn't lost.
  if (!rateLimitById(MOLLIE_WEBHOOK_LIMIT, id).ok) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  const url = `https://api.mollie.com/v2/payments/${id}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${key}` },
    cache: 'no-store',
  }).catch(() => null);
  if (!res || res.status >= 500) return NextResponse.json({ error: 'lookup_failed' }, { status: 500 });
  if (!res.ok) return NextResponse.json({ received: true });

  const payment = (await res.json()) as MolliePayment;
  // The same webhook fires again for refunds and chargebacks, with the status
  // still "paid". Those aren't new orders.
  const reversed = Number(payment.amountRefunded?.value ?? 0) > 0 || Number(payment.amountChargedBack?.value ?? 0) > 0;
  if (payment.status !== 'paid' || reversed) return NextResponse.json({ received: true });

  const m = payment.metadata ?? {};
  if (m.notified) return NextResponse.json({ received: true });

  const result = await notifyOrder({
    reference: payment.id.replace('tr_', '').toUpperCase(),
    payment: `Mollie — paid (${payment.id})`,
    total: `${payment.amount.value} ${payment.amount.currency}`,
    email: m.email,
    phone: m.phone,
    shipTo: m.shipTo,
    note: m.note,
    items: [m.items || 'See the order in your Mollie dashboard'],
  });

  if (!result.demo && !result.delivered) return NextResponse.json({ error: 'delivery_failed' }, { status: 500 });

  // Remember on the payment itself that this order was sent, so a repeated call
  // doesn't send it again. If it fails, the worst case is a second email.
  await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ metadata: { ...m, notified: '1' } }),
    cache: 'no-store',
  }).catch(() => undefined);
  return NextResponse.json({ received: true });
}
