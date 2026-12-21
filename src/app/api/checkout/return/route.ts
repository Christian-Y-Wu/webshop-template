import { NextRequest, NextResponse } from 'next/server';
import { notifyOrder } from '@/lib/order-notify';
import { paypalAccessToken, paypalApiBase } from '@/lib/payments';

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

/** Tell the owner. The money is already taken, so a failure here must never
 *  turn a paid order into an error page; it's logged and the buyer moves on. */
async function notifyPaid(orderId: string, accessToken: string) {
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
      payment: `PayPal — paid (${orderId})`,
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
    console.error(`[paypal] order ${orderId} is paid but the notification failed:`, err);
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
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      cache: 'no-store',
    });
    const data = (await res.json().catch(() => null)) as { status?: string } | null;

    // 422 with ORDER_ALREADY_CAPTURED happens when a buyer refreshes the
    // return URL — that's a success from their point of view, not a failure.
    const captured = res.ok && data?.status === 'COMPLETED';
    const alreadyDone = res.status === 422 && JSON.stringify(data ?? {}).includes('ORDER_ALREADY_CAPTURED');

    if (!captured && !alreadyDone) {
      console.error(`[paypal] capture failed for ${orderId}: ${res.status}`);
      return NextResponse.redirect(`${origin}/checkout?payment=failed`);
    }
    if (captured) await notifyPaid(orderId, accessToken);
  } catch {
    return NextResponse.redirect(`${origin}/checkout?payment=failed`);
  }

  return NextResponse.redirect(`${origin}/checkout/success?order=${encodeURIComponent(orderId)}`);
}
