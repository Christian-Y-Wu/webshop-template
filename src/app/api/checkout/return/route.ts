import { NextRequest, NextResponse } from 'next/server';
import { capturePaypal } from '@/lib/payments/paypal';
import { CHECKOUT_LIMIT, rateLimit } from '@/lib/rate-limit';
import { publicOrigin } from '@/lib/security/request';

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

export async function GET(req: NextRequest) {
  const origin = publicOrigin(req);
  const provider = req.nextUrl.searchParams.get('provider');
  // PayPal appends the order id as `token`.
  const orderId = req.nextUrl.searchParams.get('token');

  if (provider !== 'paypal' || !orderId) return NextResponse.redirect(`${origin}/checkout`);
  if (!rateLimit({ ...CHECKOUT_LIMIT, name: 'checkout-return' }, req).ok) {
    return NextResponse.redirect(`${origin}/checkout?payment=failed`);
  }

  const state = await capturePaypal(orderId);
  return NextResponse.redirect(
    state === 'failed'
      ? `${origin}/checkout?payment=failed`
      : `${origin}/checkout/success?provider=paypal&order=${encodeURIComponent(orderId)}`,
  );
}
