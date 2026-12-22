import type { NextRequest } from 'next/server';
import {
  ADMIN_LOGIN_GLOBAL_LIMIT,
  ADMIN_LOGIN_LIMIT,
  clientIp,
  rateLimitById,
  rateLimitPeekById,
  rateLimitResetById,
} from '@/lib/rate-limit';
import { fromStore } from '@/lib/security/request';
import {
  ADMIN_COOKIE,
  DEVICE_COOKIE,
  DEVICE_DAYS,
  SESSION_HOURS,
  createDeviceToken,
  createSessionToken,
  readDeviceToken,
  timingSafeEqualStr,
  verifySessionToken,
} from './session';

/* ==========================================================================
   ADMIN AUTH — server-side helpers for the /api/admin/* routes.

   Security model (see SECURITY.md):
   - The studio only exists when ADMIN_PASSWORD is set. No password, no admin
     surface — a fresh deploy exposes nothing. In production it must also be a
     real one: under 12 characters, and the studio stays off.
   - Login is rate-limited per visitor and in total, and compares constant-time,
     so the password can't be brute-forced or timed.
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

/* ---- Signing in ------------------------------------------------------------
   Three limits, each closing what the one before leaves open:
   1. Five wrong passwords per visitor, and one IPv6 customer is one visitor.
   2. Sixty from everybody together, so a thousand visitors don't get five each.
   3. That second limit alone would let a stranger lock the owner out by failing
      on purpose. So a browser that has signed in before carries a signed mark,
      has five tries of its own, and doesn't notice what strangers do.
   Only wrong passwords count: nobody is locked out by working. */

export type LoginAttempt = { ok: true } | { ok: false; blocked: false } | { ok: false; blocked: true; retryAfterS: number };

export async function attemptLogin(req: NextRequest, password: string): Promise<LoginAttempt> {
  const expected = adminPassword();
  if (!expected) return { ok: false, blocked: false };
  const device = await readDeviceToken(req.cookies.get(DEVICE_COOKIE)?.value, expected);
  const id = device ? `device:${device}` : clientIp(req, 3);

  // Nothing is awaited from here on. Otherwise a thousand requests at once
  // could all pass the check before the first of them is counted.
  const mine = rateLimitPeekById(ADMIN_LOGIN_LIMIT, id);
  const all = rateLimitPeekById(ADMIN_LOGIN_GLOBAL_LIMIT, 'all');
  if (!mine.ok || (!device && !all.ok)) {
    return { ok: false, blocked: true, retryAfterS: Math.max(mine.retryAfterS, device ? 0 : all.retryAfterS) };
  }
  // Constant-time, so how long the answer takes says nothing about the password.
  if (timingSafeEqualStr(password, expected)) {
    rateLimitResetById(ADMIN_LOGIN_LIMIT, id);
    return { ok: true };
  }
  rateLimitById(ADMIN_LOGIN_LIMIT, id);
  if (!device) rateLimitById(ADMIN_LOGIN_GLOBAL_LIMIT, 'all');
  return { ok: false, blocked: false };
}

/** The mark of a browser that has signed in. It opens nothing by itself. */
export async function issueDevice(): Promise<{ name: string; value: string; options: object }> {
  return {
    name: DEVICE_COOKIE,
    value: await createDeviceToken(adminPassword()!),
    options: {
      httpOnly: true,
      sameSite: 'strict' as const,
      secure: process.env.NODE_ENV === 'production',
      path: '/api/admin/login',
      maxAge: DEVICE_DAYS * 24 * 60 * 60,
    },
  };
}

/* ---- Session --------------------------------------------------------------- */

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
