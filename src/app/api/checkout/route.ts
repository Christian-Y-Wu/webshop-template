import { NextRequest, NextResponse } from 'next/server';
import { siteConfig } from '@/config/site';
import { parseCustomer } from '@/lib/customer';
import { sameOrigin } from '@/lib/form-submission';
import { computeTotals } from '@/lib/order-totals';
import { startCheckout } from '@/lib/payments';
import { priceCart, toPricedLines } from '@/lib/pricing';
import { CHECKOUT_LIMIT, rateLimit } from '@/lib/rate-limit';

/* ==========================================================================
   POST /api/checkout — hand the order to whichever payment provider the store
   has configured (Admin Studio → Payments & checkout).

   The route knows nothing about Stripe, PayPal or Mollie: it prices the cart,
   checks the delivery details and calls `startCheckout`. Changing provider is
   a setting; see src/lib/payments/index.ts.

   What is trusted from the client: which products, which variants, how many.
   What is NOT: prices, titles, shipping, tax, the discount or the total. All
   of those come from the catalogue and the store's own settings, so a tampered
   request can only change what is ordered — never what it costs.

   Connecting a real backend? Swap `priceCart` (src/lib/pricing.ts) for a
   lookup in it; everything downstream stays the same.
   ========================================================================== */

export async function POST(req: NextRequest) {
  if (!sameOrigin(req.headers.get('origin'), req.headers.get('host') ?? req.nextUrl.host)) {
    return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  }
  const { ok: allowed, retryAfterS } = rateLimit(CHECKOUT_LIMIT, req);
  if (!allowed) {
    return NextResponse.json(
      { error: 'rate_limited', message: 'Too many attempts. Please wait a few minutes and try again.' },
      { status: 429, headers: { 'Retry-After': String(retryAfterS) } },
    );
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;

  const { lines, problems } = priceCart(body?.lines);
  if (problems.length > 0) {
    return NextResponse.json({ error: 'cart_changed', message: problems.join(' '), problems }, { status: 409 });
  }
  if (lines.length === 0) {
    return NextResponse.json({ error: 'empty_cart', message: 'Your cart is empty.' }, { status: 400 });
  }

  const needsShipping = lines.some((l) => !l.digital);
  // Only Stripe's hosted page can collect the address for us, and a payment
  // link collects everything on its own page.
  const { provider } = siteConfig.checkout;
  const express = body?.express === true && provider === 'stripe' && siteConfig.checkout.expressCheckout;
  const elsewhere = express || provider === 'paymentLink';
  const { customer, errors } = parseCustomer(body?.customer, {
    contact: !elsewhere,
    address: needsShipping && !elsewhere,
  });
  if (Object.keys(errors).length > 0) {
    return NextResponse.json(
      { error: 'invalid_details', message: 'Please check the highlighted fields.', fields: errors },
      { status: 400 },
    );
  }

  const priced = toPricedLines(lines);
  const totals = computeTotals(priced, typeof body?.discountCode === 'string' ? body.discountCode : undefined);

  // The buyer agreed to the number on the button. If the shop has changed
  // since the page loaded, show the new total instead of charging it.
  if (typeof body?.expectedTotal === 'number' && Math.abs(body.expectedTotal - totals.total) > 0.005) {
    return NextResponse.json(
      {
        error: 'cart_changed',
        message: 'Prices or offers have changed since you opened this page. Please reload and check your total.',
      },
      { status: 409 },
    );
  }

  const outcome = await startCheckout({
    lines: priced,
    ...totals,
    customer,
    needsShipping,
    express,
    origin: req.nextUrl.origin,
  });

  switch (outcome.kind) {
    case 'redirect':
      return NextResponse.json({ url: outcome.url });

    case 'placed':
      return NextResponse.json({
        placed: true,
        reference: outcome.reference,
        instructions: outcome.instructions,
        // False means nobody was emailed — the studio's Launch Checklist says
        // the same thing, but the buyer's confirmation shouldn't imply it went
        // somewhere it didn't.
        delivered: outcome.delivered,
      });

    case 'unavailable':
      return NextResponse.json({
        error: 'not_configured',
        reason: outcome.reason,
        provider: outcome.provider,
        missing: outcome.missing,
        currency: siteConfig.defaultCurrency,
      });

    case 'error':
    default:
      return NextResponse.json({ error: 'provider_error', message: outcome.message }, { status: 502 });
  }
}
