import { NextRequest, NextResponse } from 'next/server';
import { siteConfig } from '@/config/site';
import { getProductById } from '@/lib/data/products';
import { LIMITS, cleanText, isBot, isValidEmail, sameOrigin } from '@/lib/form-submission';
import { notify } from '@/lib/notify';
import { RESTOCK_LIMIT, rateLimit } from '@/lib/rate-limit';

/* POST /api/restock — "email me when it's back". Reaches the owner through the
   same channels as the contact form, so there is a list to write to when the
   stock arrives (and proof of demand before you reorder). */

export async function POST(req: NextRequest) {
  if (!siteConfig.features.backInStock) return NextResponse.json({ ok: false, error: 'off' }, { status: 404 });
  if (!sameOrigin(req.headers.get('origin'), req.headers.get('host') ?? req.nextUrl.host)) {
    return NextResponse.json({ ok: false, error: 'bad_origin' }, { status: 403 });
  }
  const { ok: allowed, retryAfterS } = rateLimit(RESTOCK_LIMIT, req);
  if (!allowed) {
    return NextResponse.json(
      { ok: false, error: 'rate_limited' },
      { status: 429, headers: { 'Retry-After': String(retryAfterS) } },
    );
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (isBot(body)) return NextResponse.json({ ok: true });

  const email = cleanText(body?.email, LIMITS.email);
  const product = getProductById(cleanText(body?.productId, 120));
  if (!isValidEmail(email)) return NextResponse.json({ ok: false, error: 'invalid_email' }, { status: 400 });
  if (!product) return NextResponse.json({ ok: false, error: 'missing_fields' }, { status: 400 });

  const result = await notify({
    kind: 'restock',
    subject: `Back-in-stock request: ${product.title}`,
    replyTo: email,
    fields: [
      { label: 'Product', value: product.title },
      { label: 'Variant', value: cleanText(body?.variant, 120) || 'any' },
      { label: 'Email', value: email },
    ],
  });
  if (!result.demo && !result.delivered) {
    return NextResponse.json({ ok: false, error: 'delivery_failed' }, { status: 502 });
  }
  return NextResponse.json({ ok: true, demo: result.demo });
}
