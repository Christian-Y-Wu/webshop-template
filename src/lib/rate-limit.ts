import type { NextRequest } from 'next/server';

/* ==========================================================================
   RATE LIMITING — a small per-IP fixed-window counter.

   Shared by every public write endpoint (admin login, checkout, contact,
   newsletter, chat …) so they all throttle the same way instead of each
   inventing its own.

   Storage is in-memory, which is the right trade-off for this template: it
   needs no database, survives nothing, and is per-instance. That is enough
   to stop a bored script and an accidental double-submit. If you scale the
   store to several serverless instances, swap the Map for a shared store
   (Upstash Redis, Vercel KV) — the exported functions are the only thing the
   routes touch, so nothing else has to change.
   ========================================================================== */

export interface RateLimitRule {
  /** Distinct namespace so two endpoints never share a counter. */
  name: string;
  /** How many requests are allowed inside the window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

export interface RateLimitResult {
  ok: boolean;
  /** Requests left in the current window (0 once blocked). */
  remaining: number;
  /** Seconds until the window resets — the `Retry-After` value. */
  retryAfterS: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

/* Buckets are only ever added on write, so a long-running server would grow
   the Map forever. Sweeping expired entries on every 500th write keeps it
   bounded without a timer that would hold a serverless instance awake. */
let writes = 0;
const SWEEP_EVERY = 500;

function sweep(now: number) {
  for (const [key, bucket] of buckets) {
    if (now > bucket.resetAt) buckets.delete(key);
  }
}

/**
 * The visitor's IP, from the one place in the headers they cannot write.
 *
 * `x-forwarded-for` is a list: each proxy adds the address it heard from to
 * the RIGHT, and everything to the left of that came with the request. Reading
 * the left-most entry — the usual snippet — lets anyone pick a new "IP" per
 * request and walk past the limiter. So:
 *
 *   TRUSTED_PROXY=cloudflare  use cf-connecting-ip (only if ALL traffic comes
 *                             through Cloudflare — otherwise it is just a header)
 *   TRUSTED_PROXY=2           there are two proxies in front: second from the right
 *   unset                     Vercel: its own x-real-ip. Anywhere else: one proxy,
 *                             so the right-most entry.
 */
export function clientIp(req: { headers: Headers }, v6Groups?: number): string {
  return networkOf(rawIp(req), v6Groups);
}

/**
 * What one visitor can't change: their IPv4 address, or the first half of
 * their IPv6 one. A single connection owns all 18 quintillion addresses in the
 * other half, and could use a new one for every request. Some get more: with
 * `v6Groups` 3 it is the /48 a provider hands one customer at most.
 */
export function networkOf(ip: string, v6Groups = 4): string {
  const v4 = /(?:^|:)(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?$/.exec(ip);
  if (v4) return v4[1];
  const v6 = ip.replace(/^\[/, '').replace(/\](?::\d+)?$/, '').replace(/%.*$/, '');
  if (!/^[\da-f:]+$/i.test(v6) || !v6.includes(':')) return ip;
  const [head, tail] = v6.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, v6Groups).map((g) => (Number.parseInt(g, 16) || 0).toString(16)).join(':')}::/${v6Groups * 16}`;
}

function rawIp(req: { headers: Headers }): string {
  const setting = (process.env.TRUSTED_PROXY ?? '').trim().toLowerCase();
  const realIp = req.headers.get('x-real-ip')?.trim();

  if (setting === 'cloudflare') {
    const cf = req.headers.get('cf-connecting-ip')?.trim();
    if (cf) return cf;
  }
  if (!setting && process.env.VERCEL && realIp) return realIp;

  const chain = (req.headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean);
  const hops = Math.max(1, Number.parseInt(setting, 10) || 1);
  return chain[Math.max(0, chain.length - hops)] || realIp || 'local';
}

function bucketKey(rule: RateLimitRule, id: string) {
  return `${rule.name}:${id}`;
}

/**
 * Count one request against `rule` and report whether it may proceed.
 * Call this once per request that should be limited.
 */
export function rateLimit(rule: RateLimitRule, req: NextRequest): RateLimitResult {
  return rateLimitById(rule, clientIp(req));
}

/** Same as `rateLimit`, but for a caller that already knows the identity. */
export function rateLimitById(rule: RateLimitRule, id: string): RateLimitResult {
  const now = Date.now();
  if (++writes % SWEEP_EVERY === 0) sweep(now);

  const key = bucketKey(rule, id);
  const bucket = buckets.get(key);

  if (!bucket || now > bucket.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + rule.windowMs });
    return { ok: true, remaining: rule.limit - 1, retryAfterS: 0 };
  }

  bucket.count += 1;
  if (bucket.count > rule.limit) {
    return {
      ok: false,
      remaining: 0,
      retryAfterS: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  return { ok: true, remaining: rule.limit - bucket.count, retryAfterS: 0 };
}

/** Peek at a bucket without counting the request against it. */
export function rateLimitPeekById(rule: RateLimitRule, id: string): RateLimitResult {
  const bucket = buckets.get(bucketKey(rule, id));
  const now = Date.now();
  if (!bucket || now > bucket.resetAt) {
    return { ok: true, remaining: rule.limit, retryAfterS: 0 };
  }
  if (bucket.count >= rule.limit) {
    return {
      ok: false,
      remaining: 0,
      retryAfterS: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  return { ok: true, remaining: rule.limit - bucket.count, retryAfterS: 0 };
}

/** Forget a bucket — e.g. after a successful login. */
export function rateLimitResetById(rule: RateLimitRule, id: string): void {
  buckets.delete(bucketKey(rule, id));
}

/** Test-only: drop every bucket so cases can't leak into each other. */
export function __resetRateLimits(): void {
  buckets.clear();
  writes = 0;
}

/* ---- The rules the app actually uses -------------------------------------- */

/**
 * Wrong admin passwords from EVERYONE together. The limit per visitor stops one
 * machine; this stops a thousand of them taking five guesses each. A browser
 * that has signed in before is not held to it (src/lib/admin/auth.ts).
 */
export const ADMIN_LOGIN_GLOBAL_LIMIT: RateLimitRule = {
  name: 'admin-login-all',
  limit: 60,
  windowMs: 15 * 60 * 1000,
};

/**
 * Checkout attempts. Enough for a shopper who mistypes; too few to test stolen
 * cards, flood the order inbox or fill a Stripe account with coupons.
 */
export const CHECKOUT_LIMIT: RateLimitRule = {
  name: 'checkout',
  limit: 12,
  windowMs: 10 * 60 * 1000,
};

/** Mail the store sends to an address a visitor typed, counted per address. */
export const CUSTOMER_MAIL_LIMIT: RateLimitRule = {
  name: 'customer-mail',
  limit: 4,
  windowMs: 60 * 60 * 1000,
};

/** Back-in-stock requests. */
export const RESTOCK_LIMIT: RateLimitRule = {
  name: 'restock',
  limit: 10,
  windowMs: 10 * 60 * 1000,
};

/** Withdrawal and return requests. */
export const WITHDRAWAL_LIMIT: RateLimitRule = {
  name: 'withdrawal',
  limit: 6,
  windowMs: 10 * 60 * 1000,
};

/** Calls from payment providers. High: a sale must never be turned away. */
export const WEBHOOK_LIMIT: RateLimitRule = {
  name: 'webhook',
  limit: 300,
  windowMs: 60 * 1000,
};

/** Admin password guesses: deliberately tight. */
export const ADMIN_LOGIN_LIMIT: RateLimitRule = {
  name: 'admin-login',
  limit: 5,
  windowMs: 15 * 60 * 1000,
};

/** Contact messages: generous for a human, useless for a spam bot. */
export const CONTACT_LIMIT: RateLimitRule = {
  name: 'contact',
  limit: 5,
  windowMs: 10 * 60 * 1000,
};

/** Newsletter sign-ups: a visitor legitimately does this once. */
export const NEWSLETTER_LIMIT: RateLimitRule = {
  name: 'newsletter',
  limit: 10,
  windowMs: 10 * 60 * 1000,
};

/** Chat messages: a real conversation, not a way to spend someone's AI budget. */
export const CHAT_LIMIT: RateLimitRule = {
  name: 'chat',
  limit: 30,
  windowMs: 10 * 60 * 1000,
};

/** Admin copy generation: already behind a login, capped against runaway loops. */
export const AI_ASSIST_LIMIT: RateLimitRule = {
  name: 'ai-assist',
  limit: 40,
  windowMs: 10 * 60 * 1000,
};

/** Mollie's webhook, per payment. Mollie itself retries less often than this. */
export const MOLLIE_WEBHOOK_LIMIT: RateLimitRule = {
  name: 'mollie-webhook',
  limit: 10,
  windowMs: 60 * 60 * 1000,
};
