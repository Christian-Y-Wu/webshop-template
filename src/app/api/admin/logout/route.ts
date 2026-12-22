import { NextRequest, NextResponse } from 'next/server';
import { adminPassword } from '@/lib/admin/auth';
import { ADMIN_COOKIE, revokeSessionToken, verifySessionToken } from '@/lib/admin/session';
import { fromStore } from '@/lib/security/request';

/* POST /api/admin/logout — end the session: forget the cookie, and refuse the
   token it held if someone kept a copy. */

export async function POST(req: NextRequest) {
  if (!fromStore(req, { strict: true })) {
    return NextResponse.json({ error: 'bad_origin' }, { status: 403 });
  }
  const token = req.cookies.get(ADMIN_COOKIE)?.value;
  // Only a token this store signed goes on the list, or anyone could fill it.
  if (await verifySessionToken(token, adminPassword())) revokeSessionToken(token);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE, '', {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}
