import { NextRequest, NextResponse } from 'next/server';
import {
  adminEnabled,
  checkPassword,
  clearFailedLogins,
  issueSession,
  loginBlocked,
  recordFailedLogin,
  passwordTooWeak,
} from '@/lib/admin/auth';
import { fromStore, readJson } from '@/lib/security/request';

/* POST /api/admin/login — exchange the admin password for a signed session
   cookie. Rate-limited per IP and overall; constant-time comparison. */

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

  const { blocked, retryAfterS } = loginBlocked(req);
  if (blocked) {
    return NextResponse.json(
      { error: 'rate_limited', retryAfterS },
      { status: 429, headers: { 'Retry-After': String(retryAfterS) } },
    );
  }

  const parsed = await readJson(req, 4096);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  const { body } = parsed;

  // Nothing typed is not a guess: only real attempts count toward the limit.
  if (typeof body.password !== 'string' || body.password === '') {
    return NextResponse.json({ error: 'missing_password' }, { status: 400 });
  }

  const ok = await checkPassword(body.password);

  if (!ok) {
    recordFailedLogin(req);
    return NextResponse.json({ error: 'invalid_password' }, { status: 401 });
  }

  clearFailedLogins(req);
  const cookie = await issueSession();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(cookie.name, cookie.value, cookie.options);
  return res;
}
