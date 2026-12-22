import type { NextRequest } from 'next/server';
import { sameOrigin } from '@/lib/form-submission';
import { normalizeUrl } from '@/lib/site-url';

/* ==========================================================================
   REQUEST GUARDS — what every endpoint that accepts a POST needs first.

     readJson      parse JSON, but refuse a body that is too big or that isn't
                   declared as JSON. An HTML form on another site can only send
                   three content types, and application/json isn't one of them.
     fromStore     is this request from the store's own pages?
     publicOrigin  the store's own address, for return URLs — taken from the
                   configuration when there is one, not from a Host header the
                   caller controls.
   ========================================================================== */

export type JsonResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; status: 400 | 413 | 415; error: 'bad_json' | 'too_large' | 'not_json' };

/** Generous for a cart or a contact message; tiny next to an attack. */
export const DEFAULT_BODY_LIMIT = 64 * 1024;

export async function readJson(req: Request, maxBytes = DEFAULT_BODY_LIMIT): Promise<JsonResult> {
  const type = (req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') return { ok: false, status: 415, error: 'not_json' };

  const text = await readText(req, maxBytes);
  if (text === null) return { ok: false, status: 413, error: 'too_large' };

  try {
    const body: unknown = JSON.parse(text);
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return { ok: false, status: 400, error: 'bad_json' };
    }
    return { ok: true, body: body as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'bad_json' };
  }
}

/** The body as text, or null once it passes `maxBytes`. Stops reading there. */
export async function readText(req: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(req.headers.get('content-length') ?? 0);
  if (declared > maxBytes) return null;
  if (!req.body) return '';

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** The configured public URL's host, when the owner has set one. */
function configuredHost(): string | null {
  const raw = process.env.NEXT_PUBLIC_SITE_URL;
  if (!raw?.trim()) return null;
  try {
    return new URL(normalizeUrl(raw)).host;
  } catch {
    return null;
  }
}

/**
 * True when the request comes from the store's own pages. `strict` also
 * refuses a request with no Origin at all — right for anything a browser
 * always sends it on (admin saves, checkout), too strict for a health check.
 */
export function fromStore(req: NextRequest, { strict = false } = {}): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return !strict;
  if (sameOrigin(origin, req.nextUrl.host)) return true;
  // Behind a proxy that rewrites Host, the visitor's address bar still shows
  // the configured domain — that is the store too.
  const host = configuredHost();
  return host !== null && sameOrigin(origin, host);
}

/** Scheme + host for return URLs. Never trusts Host once a domain is set. */
export function publicOrigin(req: NextRequest): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL;
  const preview = process.env.VERCEL_ENV === 'preview';
  if (process.env.NODE_ENV === 'production' && !preview && raw?.trim() && configuredHost()) {
    return new URL(normalizeUrl(raw)).origin;
  }
  return req.nextUrl.origin;
}
