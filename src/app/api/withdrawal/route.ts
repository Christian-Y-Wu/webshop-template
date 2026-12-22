import { NextRequest, NextResponse } from 'next/server';
import { siteConfig } from '@/config/site';
import { LIMITS, cleanMultiline, cleanText, isBot, isValidEmail, withoutLinks } from '@/lib/form-submission';
import { escapeHtml, notify, sendCustomerMail } from '@/lib/notify';
import { fill, mailTexts } from '@/lib/order/mail-texts';
import { WITHDRAWAL_LIMIT, rateLimit } from '@/lib/rate-limit';
import { fromStore, readJson } from '@/lib/security/request';

/* ==========================================================================
   POST /api/withdrawal — a customer withdraws from a purchase.

   EU consumers have 14 days to change their mind, and since 19 June 2026 a
   shop that sells through a website must let them say so there (Directive
   (EU) 2023/2673, which added Article 11a to the Consumer Rights Directive):
   name, which contract, where to send the receipt, one button to confirm — and
   a receipt without delay, with what was said and when.

   The store is told first. Only when that worked is the customer told it was
   received: a receipt for a message nobody got would be worse than an error.
   ========================================================================== */

export async function POST(req: NextRequest) {
  if (!siteConfig.features.withdrawalForm) return NextResponse.json({ ok: false, error: 'disabled' }, { status: 404 });
  if (!fromStore(req)) return NextResponse.json({ ok: false, error: 'bad_origin' }, { status: 403 });

  const { ok: allowed, retryAfterS } = rateLimit(WITHDRAWAL_LIMIT, req);
  if (!allowed) {
    return NextResponse.json(
      { ok: false, error: 'rate_limited', retryAfterS },
      { status: 429, headers: { 'Retry-After': String(retryAfterS) } },
    );
  }

  const parsed = await readJson(req);
  if (!parsed.ok) return NextResponse.json({ ok: false, error: parsed.error }, { status: parsed.status });
  const { body } = parsed;
  if (isBot(body)) return NextResponse.json({ ok: true, demo: false, receivedAt: new Date().toISOString() });

  const name = cleanText(body.name, LIMITS.name);
  const reference = cleanText(body.reference, 60);
  const email = cleanText(body.email, LIMITS.email);
  const items = cleanMultiline(body.items, 600);
  if (!name || !reference) return NextResponse.json({ ok: false, error: 'missing_fields' }, { status: 400 });
  if (!isValidEmail(email)) return NextResponse.json({ ok: false, error: 'invalid_email' }, { status: 400 });

  const receivedAt = new Date();
  const result = await notify({
    kind: 'withdrawal',
    subject: `Withdrawal from order ${reference}`,
    replyTo: email,
    fields: [
      { label: 'Name', value: name },
      { label: 'Order', value: reference },
      { label: 'Concerns', value: items || 'The whole order' },
      { label: 'Email', value: email },
      { label: 'Received', value: receivedAt.toISOString() },
      { label: 'What to do', value: 'Refund within 14 days. You may wait until the goods are back or proof of return is in.' },
    ],
  });
  if (!result.demo && !result.delivered) {
    return NextResponse.json({ ok: false, error: 'delivery_failed' }, { status: 502 });
  }

  const locale = siteConfig.languages.find((l) => l.code === body.locale)?.code ?? siteConfig.defaultLanguage;
  const t = mailTexts(locale);
  // Echoed to an address anyone could have typed, so without web addresses.
  const rows: [string, string][] = [
    [t.reference, withoutLinks(reference)],
    [t.withdrawalName, withoutLinks(name)],
    ...(items ? [[t.withdrawalScope, withoutLinks(items)] as [string, string]] : []),
    [
      t.withdrawalReceived,
      `${receivedAt.toLocaleString(locale, { dateStyle: 'long', timeStyle: 'long', timeZone: 'UTC' })}`,
    ],
  ];
  const receipt = await sendCustomerMail({
    to: email,
    subject: fill(t.withdrawalSubject, { ref: withoutLinks(reference) }),
    text: [t.withdrawalIntro, rows.map(([a, b]) => `${a}: ${b}`).join('\n'), t.withdrawalNext, siteConfig.name].join('\n\n'),
    html: [
      '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.6;color:#1a1816;max-width:560px">',
      `<p>${escapeHtml(t.withdrawalIntro)}</p>`,
      `<p>${rows.map(([a, b]) => `${escapeHtml(a)}: <strong>${escapeHtml(b)}</strong>`).join('<br>')}</p>`,
      `<p>${escapeHtml(t.withdrawalNext)}</p>`,
      `<p>${escapeHtml(siteConfig.name)}</p>`,
      '</div>',
    ].join(''),
  });

  return NextResponse.json({ ok: true, demo: result.demo, receipt, receivedAt: receivedAt.toISOString() });
}
