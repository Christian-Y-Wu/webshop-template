import { NextRequest, NextResponse } from 'next/server';
import { siteConfig } from '@/config/site';
import { getProductById } from '@/lib/data/products';
import { LIMITS, cleanMultiline, cleanText, isBot, isValidEmail, sameOrigin } from '@/lib/form-submission';
import { notify } from '@/lib/notify';
import { REVIEW_LIMIT, rateLimit } from '@/lib/rate-limit';

/* POST /api/reviews — a customer's review, sent to the owner to approve.

   Nothing is published by this route. The message ends with a ready-made JSON
   entry; pasting it into src/lib/data/custom-reviews.json is the approval.
   `verified` starts out false: only you can match the email to an order. */

export async function POST(req: NextRequest) {
  if (!siteConfig.features.reviews) return NextResponse.json({ ok: false, error: 'off' }, { status: 404 });
  if (!sameOrigin(req.headers.get('origin'), req.headers.get('host') ?? req.nextUrl.host)) {
    return NextResponse.json({ ok: false, error: 'bad_origin' }, { status: 403 });
  }
  const { ok: allowed, retryAfterS } = rateLimit(REVIEW_LIMIT, req);
  if (!allowed) {
    return NextResponse.json(
      { ok: false, error: 'rate_limited' },
      { status: 429, headers: { 'Retry-After': String(retryAfterS) } },
    );
  }

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (isBot(body)) return NextResponse.json({ ok: true });

  const product = getProductById(cleanText(body?.productId, 120));
  const rating = Number(body?.rating);
  const author = cleanText(body?.author, 60);
  const email = cleanText(body?.email, LIMITS.email);
  const title = cleanText(body?.title, 100);
  const text = cleanMultiline(body?.body, 2000);

  if (!product || !author || !title || !text || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ ok: false, error: 'missing_fields' }, { status: 400 });
  }
  if (!isValidEmail(email)) return NextResponse.json({ ok: false, error: 'invalid_email' }, { status: 400 });

  const entry = {
    id: `r-${crypto.randomUUID().slice(0, 8)}`,
    productId: product.id,
    author,
    rating,
    title,
    body: text,
    date: new Date().toISOString().slice(0, 10),
    verified: false,
    helpful: 0,
  };

  const result = await notify({
    kind: 'review',
    subject: `New ${rating}★ review: ${product.title}`,
    replyTo: email,
    fields: [
      { label: 'Product', value: product.title },
      { label: 'Rating', value: `${rating} / 5` },
      { label: 'Name', value: author },
      { label: 'Email', value: email },
      { label: 'Title', value: title },
      { label: 'Review', value: text },
      { label: 'To publish, add to custom-reviews.json', value: JSON.stringify(entry, null, 2) },
    ],
  });
  if (!result.demo && !result.delivered) {
    return NextResponse.json({ ok: false, error: 'delivery_failed' }, { status: 502 });
  }
  return NextResponse.json({ ok: true, demo: result.demo });
}
