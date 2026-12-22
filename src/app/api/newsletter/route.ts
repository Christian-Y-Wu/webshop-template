import { NextRequest, NextResponse } from 'next/server';
import { siteConfig } from '@/config/site';
import { LIMITS, cleanText, isBot, isValidEmail } from '@/lib/form-submission';
import { notify } from '@/lib/notify';
import { NEWSLETTER_LIMIT, rateLimit } from '@/lib/rate-limit';
import { fromStore, readJson } from '@/lib/security/request';

/* ==========================================================================
   POST /api/newsletter — records an email sign-up.

   Used by the homepage newsletter band, the footer and the welcome popup —
   every place that previously promised "you're subscribed" and then dropped
   the address. Delivery goes through the same channels as the contact form
   (src/lib/notify.ts), so an owner configures an inbox or a webhook once and
   both work.

   Responds with the store's welcome discount code when one exists, so the
   popup's "here's 10% off" promise comes from the real discount list rather
   than a hard-coded string that can drift out of sync.
   ========================================================================== */

/** The first percentage discount is treated as the welcome offer. */
function welcomeCode(): string | null {
  const today = new Date().toISOString().slice(0, 10);
  const code = siteConfig.discountCodes.find(
    (d) => d.kind === 'percent' && d.value && !(d.endsAt && today > d.endsAt) && !(d.startsAt && today < d.startsAt),
  );
  return code?.code ?? null;
}

export async function POST(req: NextRequest) {
  if (!fromStore(req)) {
    return NextResponse.json({ ok: false, error: 'bad_origin' }, { status: 403 });
  }

  const { ok: allowed, retryAfterS } = rateLimit(NEWSLETTER_LIMIT, req);
  if (!allowed) {
    return NextResponse.json(
      { ok: false, error: 'rate_limited', retryAfterS },
      { status: 429, headers: { 'Retry-After': String(retryAfterS) } },
    );
  }

  const parsed = await readJson(req);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: parsed.status });
  const { body } = parsed;

  if (isBot(body)) {
    return NextResponse.json({ ok: true, demo: false, discountCode: welcomeCode() });
  }

  const email = cleanText(body.email, LIMITS.email);
  if (!isValidEmail(email)) {
    return NextResponse.json({ ok: false, error: 'invalid_email' }, { status: 400 });
  }

  // Where on the site the sign-up happened — useful for judging which
  // placement actually converts once the addresses land in a spreadsheet.
  const source = cleanText(body.source, 60) || 'unknown';

  const result = await notify({
    kind: 'newsletter',
    subject: `New newsletter subscriber`,
    replyTo: email,
    fields: [
      { label: 'Email', value: email },
      { label: 'Source', value: source },
    ],
  });

  if (!result.demo && !result.delivered) {
    return NextResponse.json({ ok: false, error: 'delivery_failed' }, { status: 502 });
  }

  return NextResponse.json({
    ok: true,
    demo: result.demo,
    discountCode: welcomeCode(),
  });
}
