import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/admin/auth';
import { notify } from '@/lib/notify';
import { rateLimit } from '@/lib/rate-limit';

/* POST /api/admin/test-notification — "would an order reach me?" Sends a clearly
   marked test through every configured channel and says which ones took it. */

const LIMIT = { name: 'test-notification', limit: 5, windowMs: 10 * 60 * 1000 };

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req, { mutation: true });
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });
  if (!rateLimit(LIMIT, req).ok) return NextResponse.json({ error: 'rate_limited' }, { status: 429 });

  const result = await notify({
    kind: 'test',
    subject: 'Test from your store — nothing to do',
    fields: [
      { label: 'What this is', value: 'You pressed “Send a test” in the Admin Studio.' },
      { label: 'What it means', value: 'Orders and messages from your store arrive here.' },
    ],
  });
  return NextResponse.json(result);
}
