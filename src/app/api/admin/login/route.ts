import { NextRequest, NextResponse } from 'next/server';
import { adminEnabled, attemptLogin, issueDevice, issueSession, passwordTooWeak } from '@/lib/admin/auth';
import { fromStore, readJson } from '@/lib/security/request';

/* POST /api/admin/login — exchange the admin password for a signed session
   cookie. The limits live in attemptLogin(). */

export const dynamic = 'force-dynamic';

/** Is there a studio to sign in to? Asked by the login page when it opens. */
export function GET() {
  return NextResponse.json({ state: adminEnabled() ? 'ready' : passwordTooWeak() ? 'weak' : 'off' });
}

export async function POST(req: NextRequest) {
  if (!adminEnabled()) {
    // "Too short" is said out loud: the owner set a password and can't get in.
    return NextResponse.json({ error: passwordTooWeak() ? 'weak_password' : 'admin_disabled' }, { status: 404 });
  }
  if (!fromStore(req, { strict: true })) {
    return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  }

  const parsed = await readJson(req, 4096);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  const { body } = parsed;

  // Nothing typed is not a guess: only real attempts count toward the limit.
  if (typeof body.password !== 'string' || body.password === '') {
    return NextResponse.json({ error: 'missing_password' }, { status: 400 });
  }

  const attempt = await attemptLogin(req, body.password);
  if (!attempt.ok) {
    return attempt.blocked
      ? NextResponse.json(
          { error: 'rate_limited', retryAfterS: attempt.retryAfterS },
          { status: 429, headers: { 'Retry-After': String(attempt.retryAfterS) } },
        )
      : NextResponse.json({ error: 'invalid_password' }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  for (const cookie of [await issueSession(), await issueDevice()]) {
    res.cookies.set(cookie.name, cookie.value, cookie.options);
  }
  return res;
}
