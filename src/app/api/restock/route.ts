import { NextRequest, NextResponse } from 'next/server';
import { siteConfig } from '@/config/site';
import { getProductById } from '@/lib/data/products';
import { LIMITS, cleanText, isBot, isValidEmail } from '@/lib/form-submission';
import { notify } from '@/lib/notify';
import { RESTOCK_LIMIT, rateLimit } from '@/lib/rate-limit';
import { fromStore, readJson } from '@/lib/security/request';

/* ==========================================================================
   POST /api/restock — "email me when it's back".

   The request goes to the store owner like any other message: who wants what,
   in which colour and size. That is also the most honest demand forecast a
   small shop can get. The template doesn't send the "it's back" mail itself —
   it has nowhere to keep a list — so the message says to do it.
   ========================================================================== */

export async function POST(req: NextRequest) {
  if (!siteConfig.features.backInStock) return NextResponse.json({ ok: false, error: 'disabled' }, { status: 404 });
  if (!fromStore(req)) return NextResponse.json({ ok: false, error: 'bad_origin' }, { status: 403 });

  const { ok: allowed, retryAfterS } = rateLimit(RESTOCK_LIMIT, req);
  if (!allowed) {
    return NextResponse.json(
      { ok: false, error: 'rate_limited', retryAfterS },
      { status: 429, headers: { 'Retry-After': String(retryAfterS) } },
    );
  }

  const parsed = await readJson(req);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: parsed.status });
  const { body } = parsed;
  if (isBot(body)) return NextResponse.json({ ok: true, demo: false });

  const email = cleanText(body.email, LIMITS.email);
  if (!isValidEmail(email)) return NextResponse.json({ ok: false, error: 'invalid_email' }, { status: 400 });

  const product = getProductById(cleanText(body.productId, 120));
  if (!product) return NextResponse.json({ ok: false, error: 'unknown_product' }, { status: 400 });

  const color = product.colors?.find((c) => c.name === body.color)?.name;
  const size = product.sizes?.find((s) => s === body.size);

  const result = await notify({
    kind: 'restock',
    subject: `Back-in-stock request: ${product.title}`,
    replyTo: email,
    fields: [
      { label: 'Product', value: product.title },
      ...(color ? [{ label: 'Colour', value: color }] : []),
      ...(size ? [{ label: 'Size', value: size }] : []),
      { label: 'Email', value: email },
      { label: 'What to do', value: 'Reply to this message when the product is back in stock.' },
    ],
  });

  if (!result.demo && !result.delivered) {
    return NextResponse.json({ ok: false, error: 'delivery_failed' }, { status: 502 });
  }
  return NextResponse.json({ ok: true, demo: result.demo });
}
