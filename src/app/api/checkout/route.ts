import { NextRequest, NextResponse } from 'next/server';
import { siteConfig } from '@/config/site';
import { cleanText } from '@/lib/form-submission';
import { roundMoney } from '@/lib/money';
import { parseCustomer } from '@/lib/order/address';
import { priceCart } from '@/lib/order/price-cart';
import { orderReference } from '@/lib/order/reference';
import { computeTotals } from '@/lib/order-totals';
import { paymentCookie } from '@/lib/payments/return-cookie';
import { startCheckout } from '@/lib/payments';
import { CHECKOUT_LIMIT, rateLimit } from '@/lib/rate-limit';
import { fromStore, publicOrigin, readJson } from '@/lib/security/request';
import { walletsAvailable, type DeliveryMethod } from '@/lib/shipping';

/* ==========================================================================
   POST /api/checkout — hand the order to whichever payment provider the store
   has configured (Admin Studio → Payments & checkout).

   The route knows nothing about Stripe, PayPal or Mollie: it validates the
   cart, works out the money server-side, and calls `startCheckout`. Changing
   provider is a setting; see src/lib/payments/index.ts.

   What is trusted from the client: which products, in which colour and size,
   how many — and where to send them. What is NOT: any price. Titles, prices,
   stock, shipping, tax and discounts are all looked up here.

   The browser also sends the total it showed the buyer. If the store's answer
   is a different number — a price changed since the cart was filled — nobody
   is charged: the buyer sees the new total and decides again.
   ========================================================================== */

export const dynamic = 'force-dynamic';

function refuse(status: number, error: string, extra: Record<string, unknown> = {}, headers?: HeadersInit) {
  return NextResponse.json({ error, ...extra }, { status, headers });
}

const customerNote = (customer: unknown) => (customer as { note?: unknown } | null)?.note;

export async function POST(req: NextRequest) {
  if (!fromStore(req, { strict: true })) return refuse(403, 'bad_origin');

  const limit = rateLimit(CHECKOUT_LIMIT, req);
  if (!limit.ok) return refuse(429, 'rate_limited', {}, { 'Retry-After': String(limit.retryAfterS) });

  const parsed = await readJson(req);
  if (!parsed.ok) return refuse(parsed.status, parsed.error);
  const { body } = parsed;

  const { checkout } = siteConfig;
  if (checkout.paused) return refuse(503, 'paused', { message: checkout.pausedMessage });

  const { lines, problems } = priceCart(body.lines);
  if (problems.length > 0) return refuse(409, 'cart_changed', { problems });
  if (lines.length === 0) return refuse(400, 'empty_cart');

  const digital = lines.every((l) => l.digital);
  const method: DeliveryMethod = digital
    ? 'digital'
    : body.method === 'pickup' && checkout.storePickup
      ? 'pickup'
      : 'ship';

  // A wallet order leaves the address to the provider. Anything the request
  // says about it is dropped here, so nobody can pay for one and ship to another.
  const express = body.express === true && walletsAvailable && method !== 'pickup';
  const { customer, missing } = parseCustomer(express ? { note: customerNote(body.customer) } : body.customer, method);
  if (express) delete customer.address;
  else if (missing.length > 0) return refuse(400, 'missing_details', { fields: missing });

  const totals = computeTotals(lines, typeof body.discountCode === 'string' ? body.discountCode : undefined, {
    country: customer.address?.country,
    method,
  });
  // Nothing to pay means no provider page, and so nobody to ask for an address.
  if (express && totals.total === 0) return refuse(400, 'missing_details', { fields: missing });
  if (!totals.shippingAvailable) return refuse(400, 'missing_details', { fields: ['country'] });
  if (checkout.minimumOrder > 0 && totals.items < checkout.minimumOrder) {
    return refuse(400, 'below_minimum', { minimum: checkout.minimumOrder });
  }

  const shown = body.expectedTotal;
  if (typeof shown === 'number' && roundMoney(shown, siteConfig.defaultCurrency) !== totals.total) {
    return refuse(409, 'total_changed', { total: totals.total, discountProblem: totals.discountProblem });
  }

  const locale = cleanText(body.locale, 8);
  const outcome = await startCheckout({
    reference: orderReference(),
    lines,
    totals,
    currency: siteConfig.defaultCurrency,
    method,
    customer,
    express,
    locale: siteConfig.languages.some((l) => l.code === locale) ? locale : siteConfig.defaultLanguage,
    origin: publicOrigin(req),
  });

  switch (outcome.kind) {
    case 'redirect': {
      const res = NextResponse.json({ url: outcome.url });
      // Mollie sends the buyer back without saying which payment it was.
      if (outcome.id && checkout.provider === 'mollie') res.cookies.set(paymentCookie('mollie', outcome.id));
      return res;
    }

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
        // Which keys are missing is the owner's business: shown while building
        // the store, not to the public.
        missing: process.env.NODE_ENV === 'production' ? [] : outcome.missing,
        currency: siteConfig.defaultCurrency,
      });

    case 'error':
    default:
      return refuse(502, 'provider_error', { message: outcome.message });
  }
}
