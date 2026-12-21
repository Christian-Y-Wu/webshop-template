import { NextRequest, NextResponse } from 'next/server';
import { notifyOrder } from '@/lib/order-notify';
import { paypalAccessToken, paypalApiBase, paypalCaptureState, type PaypalCaptures } from '@/lib/payments';

/* ==========================================================================
   GET /api/checkout/return — where PayPal sends the buyer after approval.

   PayPal's flow is two-step: approving an order does NOT take the money, the
   merchant has to capture it. That capture happens here, and only then is the
   buyer forwarded to the success page. Skipping this route is the classic
   PayPal integration bug — a shop full of approved orders that were never paid.

   Stripe and Mollie capture on their side, so they redirect straight to
   /checkout/success and never touch this route.
   ========================================================================== */

export const dynamic = 'force-dynamic';

interface PaypalOrder {
  payer?: { email_address?: string };
  purchase_units?: {
    custom_id?: string;
    amount?: { value: string; currency_code: string };
    items?: { name: string; quantity: string }[];
    shipping?: { name?: { full_name?: string }; address?: Record<string, string> };
  }[];
}

/** Tell the owner. The buyer has already paid, so a failure here must never
 *  turn their order into an error page; it's logged and the buyer moves on. */
async function notifyOwner(orderId: string, accessToken: string, paid: boolean) {
  try {
    const res = await fetch(`${paypalApiBase()}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: 'no-store',
    });
    const order = (await res.json()) as PaypalOrder;
    const unit = order.purchase_units?.[0];
    const a = unit?.shipping?.address;
    await notifyOrder({
      reference: orderId,
      payment: paid
        ? `PayPal — paid (${orderId})`
        : `PayPal — PENDING, don’t ship yet. Check the payment in PayPal first (${orderId})`,
      total: unit?.amount ? `${unit.amount.value} ${unit.amount.currency_code}` : 'see PayPal',
      email: order.payer?.email_address,
      shipTo: a
        ? [
            unit?.shipping?.name?.full_name,
            a.address_line_1,
            a.address_line_2,
            [a.postal_code, a.admin_area_2, a.admin_area_1].filter(Boolean).join(' '),
            a.country_code,
          ]
            .filter(Boolean)
            .join(', ')
        : undefined,
      note: unit?.custom_id,
      items: (unit?.items ?? []).map((i) => `${i.quantity}× ${i.name}`),
    });
  } catch (err) {
    console.error(`[paypal] order ${orderId} went through but the notification failed:`, err);
  }
}

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const provider = req.nextUrl.searchParams.get('provider');
  // PayPal appends the order id as `token`.
  const orderId = req.nextUrl.searchParams.get('token');

  if (provider !== 'paypal' || !orderId) {
    return NextResponse.redirect(`${origin}/checkout`);
  }

  const accessToken = await paypalAccessToken();
  if (!accessToken) {
    return NextResponse.redirect(`${origin}/checkout?payment=failed`);
  }

  try {
    const res = await fetch(`${paypalApiBase()}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        // The short answer may leave the capture's status out.
        Prefer: 'return=representation',
      },
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => null)) as PaypalCaptures | null;

    // 422 with ORDER_ALREADY_CAPTURED happens when a buyer refreshes the
    // return URL — that's a success from their point of view, not a failure.
    // The order can be COMPLETED while the money itself is held for review or
    // declined, so it's the capture that decides.
    const state = res.ok ? paypalCaptureState(data) : 'failed';
    const alreadyDone = res.status === 422 && JSON.stringify(data ?? {}).includes('ORDER_ALREADY_CAPTURED');

    if (state === 'failed' && !alreadyDone) {
      console.error(`[paypal] capture failed for ${orderId}: ${res.status}`);
      return NextResponse.redirect(`${origin}/checkout?payment=failed`);
    }
    if (state !== 'failed') await notifyOwner(orderId, accessToken, state === 'paid');
  } catch {
    return NextResponse.redirect(`${origin}/checkout?payment=failed`);
  }

  return NextResponse.redirect(`${origin}/checkout/success?order=${encodeURIComponent(orderId)}`);
}
