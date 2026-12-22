import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { adminPassword } from '@/lib/admin/auth';
import { ADMIN_COOKIE, verifySessionToken } from '@/lib/admin/session';
import { adminCsp } from '@/lib/security/csp';
import { colorModeScript } from '@/lib/theme';

/* ==========================================================================
   PROXY — protects every /admin page before it renders.

   - No ADMIN_PASSWORD configured → everything under /admin lands on the
     login page, which explains how to enable the studio. Nothing sensitive
     renders without the env var, so a fresh deploy is safe by default.
   - Session cookie is verified cryptographically (HMAC) on every request;
     invalid/expired sessions bounce to /admin/login.
   - Every admin page gets a Content-Security-Policy with a fresh nonce, so an
     injected script does not run. Next.js reads the nonce from the request
     header and puts it on its own scripts.
   - /api/admin/* routes do their own (stricter) checks in the route handlers.
   ========================================================================== */

/** The root layout's one inline script; static pages can't carry a nonce. */
const modeScriptHash = createHash('sha256').update(colorModeScript()).digest('base64');

function withCsp(req: NextRequest): NextResponse {
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64');
  const csp = adminCsp({ nonce, hashes: [modeScriptHash], dev: process.env.NODE_ENV === 'development' });

  const headers = new Headers(req.headers);
  headers.set('content-security-policy', csp);
  headers.set('x-nonce', nonce);

  const res = NextResponse.next({ request: { headers } });
  res.headers.set('Content-Security-Policy', csp);
  // A studio page must never sit in a shared cache or the back button's.
  res.headers.set('Cache-Control', 'private, no-store');
  return res;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const authed = await verifySessionToken(req.cookies.get(ADMIN_COOKIE)?.value, adminPassword());

  if (pathname === '/admin/login') {
    return authed ? NextResponse.redirect(new URL('/admin', req.url)) : withCsp(req);
  }

  if (!authed) {
    const login = new URL('/admin/login', req.url);
    if (pathname !== '/admin') login.searchParams.set('next', pathname);
    return NextResponse.redirect(login);
  }

  return withCsp(req);
}

export const config = {
  matcher: ['/admin/:path*', '/admin'],
};
