import type { NextRequest } from 'next/server';
import {
  ADMIN_LOGIN_GLOBAL_LIMIT,
  ADMIN_LOGIN_LIMIT,
  rateLimit,
  rateLimitById,
  rateLimitPeek,
  rateLimitPeekById,
  rateLimitReset,
} from '@/lib/rate-limit';
import { fromStore } from '@/lib/security/request';
import { ADMIN_COOKIE, SESSION_HOURS, createSessionToken, timingSafeEqualStr, verifySessionToken } from './session';

/* ==========================================================================
   ADMIN AUTH — server-side helpers for the /api/admin/* routes.

   Security model (see SECURITY.md):
   - The studio only exists when ADMIN_PASSWORD is set. No password, no admin
     surface — a fresh deploy exposes nothing. In production it must also be a
     real one: under 12 characters, and the studio stays off.
   - Login is rate-limited per IP, tighter while many IPs are guessing, and compares
     constant-time, so the password can't be brute-forced or timed.
   - Config WRITES are additionally restricted to `next dev` on your machine:
     the studio edits source files, which only makes sense (and only persists)
     locally. A production deployment is immutable by design.
   ========================================================================== */

export const MIN_PASSWORD_LENGTH = 12;

/** Set, but too short to be allowed on a public address. */
export function passwordTooWeak(): boolean {
  const pw = process.env.ADMIN_PASSWORD ?? '';
  return pw.length > 0 && pw.length < MIN_PASSWORD_LENGTH;
}

export function adminPassword(): string | undefined {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return undefined;
  if (process.env.NODE_ENV === 'production' && passwordTooWeak()) return undefined;
  return pw;
}

export function adminEnabled(): boolean {
  return adminPassword() !== undefined;
}

/** File writes are only allowed while developing locally. */
export function writesAllowed(): boolean {
  return process.env.NODE_ENV === 'development';
}

/* ---- Login rate limiting --------------------------------------------------
   Backed by the shared limiter in src/lib/rate-limit.ts, which every public
   write endpoint uses. Only FAILED attempts are counted here (see the login
   route), so a legitimate admin is never locked out by working.  */

export function loginBlocked(req: NextRequest): { blocked: boolean; retryAfterS: number } {
  // Under attack from many addresses, each gets two guesses instead of five.
  // Never none: shutting everybody out would hand the attacker the power to
  // lock the owner out of their own store.
  const underAttack = !rateLimitPeekById(ADMIN_LOGIN_GLOBAL_LIMIT, 'all').ok;
  const mine = rateLimitPeek(underAttack ? { ...ADMIN_LOGIN_LIMIT, limit: 2 } : ADMIN_LOGIN_LIMIT, req);
  return { blocked: !mine.ok, retryAfterS: mine.retryAfterS };
}

export function recordFailedLogin(req: NextRequest): void {
  rateLimit(ADMIN_LOGIN_LIMIT, req);
  rateLimitById(ADMIN_LOGIN_GLOBAL_LIMIT, 'all');
}

export function clearFailedLogins(req: NextRequest): void {
  rateLimitReset(ADMIN_LOGIN_LIMIT, req);
}

/* ---- Password + session ---------------------------------------------------- */

export async function checkPassword(candidate: unknown): Promise<boolean> {
  const expected = adminPassword();
  if (!expected || typeof candidate !== 'string') return false;
  // Constant-time compare (length-safe) so timing reveals nothing.
  return timingSafeEqualStr(candidate, expected);
}

export async function issueSession(): Promise<{ name: string; value: string; options: object }> {
  const token = await createSessionToken(adminPassword()!);
  return {
    name: ADMIN_COOKIE,
    value: token,
    options: {
      httpOnly: true,
      sameSite: 'strict' as const,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: SESSION_HOURS * 60 * 60,
    },
  };
}

/**
 * Gate an /api/admin route. Returns null when the request carries a valid
 * session (and, for mutations, a same-origin `Origin` header — CSRF guard);
 * otherwise an error descriptor for the route to turn into a response.
 */
export async function requireAdmin(
  req: NextRequest,
  { mutation = false }: { mutation?: boolean } = {},
): Promise<{ status: number; error: string } | null> {
  if (!adminEnabled()) {
    return { status: 404, error: 'admin_disabled' };
  }
  const token = req.cookies.get(ADMIN_COOKIE)?.value;
  if (!(await verifySessionToken(token, adminPassword()))) {
    return { status: 401, error: 'unauthorized' };
  }
  // Browsers always send Origin with a POST or PUT; require it, and ours.
  if (mutation && !fromStore(req, { strict: true })) {
    return { status: 403, error: 'bad_origin' };
  }
  return null;
}
