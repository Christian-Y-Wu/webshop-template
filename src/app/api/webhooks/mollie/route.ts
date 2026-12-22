import { NextRequest, NextResponse } from 'next/server';
import { fulfilMollie } from '@/lib/payments/mollie';
import { MOLLIE_WEBHOOK_LIMIT, WEBHOOK_LIMIT, rateLimit, rateLimitById } from '@/lib/rate-limit';
import { readText } from '@/lib/security/request';

/* ==========================================================================
   POST /api/webhooks/mollie — "something happened to payment tr_…".

   Mollie sends the payment's id and nothing else, so there is nothing to
   believe: we ask Mollie for that payment with our own key and act on the
   answer. No setup — the address goes along with every payment we create.
   ========================================================================== */

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!process.env.MOLLIE_API_KEY) return NextResponse.json({ error: 'not_configured' }, { status: 404 });
  if (!rateLimit(WEBHOOK_LIMIT, req).ok) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  const raw = await readText(req, 4096);
  const id = new URLSearchParams(raw ?? '').get('id');
  if (!id) return NextResponse.json({ error: 'bad_request' }, { status: 400 });
  // One known id could otherwise be posted over and over, a call to Mollie each.
  if (!rateLimitById(MOLLIE_WEBHOOK_LIMIT, id.slice(0, 80)).ok) {
    return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  }

  try {
    const result = await fulfilMollie(id);
    if (result === 'failed') return NextResponse.json({ error: 'delivery_failed' }, { status: 500 });
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error('[webhook/mollie]', error instanceof Error ? error.message : 'unknown error');
    return NextResponse.json({ error: 'failed' }, { status: 500 });
  }
}
