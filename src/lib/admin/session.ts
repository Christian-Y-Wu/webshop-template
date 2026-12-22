/* ==========================================================================
   ADMIN SESSION TOKENS

   Stateless, signed session tokens for the Admin Studio:

     token = "<expiresAtMs>.<random id>.<hex HMAC-SHA256 of both>"

   - The signing key is stretched from ADMIN_PASSWORD with PBKDF2 (600,000
     rounds), so a stolen cookie is not a quick way to guess the password.
     Changing the password signs everyone out. Set ADMIN_SESSION_SECRET to mix
     in a second, random secret and make guessing pointless altogether.
   - Uses only the Web Crypto API, so the exact same code runs in the proxy
     that guards /admin and in the API routes.
   - No session store: nothing to leak. Signing out also puts the token on a
     short list this server instance refuses until it would have expired.
   ========================================================================== */

/** `__Host-` makes the browser insist on HTTPS, path=/ and no other subdomain. */
export const ADMIN_COOKIE =
  process.env.NODE_ENV === 'production' ? '__Host-aura_admin' : 'aura_admin';
export const SESSION_HOURS = 8;

const encoder = new TextEncoder();
const ITERATIONS = 600_000;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/** Constant-time string equality — never short-circuits on a mismatch. */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  // XOR-in the length difference so unequal lengths still compare all bytes.
  let diff = bufA.length ^ bufB.length;
  const len = Math.max(bufA.length, bufB.length);
  for (let i = 0; i < len; i++) {
    diff |= (bufA[i % bufA.length] ?? 0) ^ (bufB[i % bufB.length] ?? 0);
  }
  return diff === 0;
}

/* Stretching takes a moment on purpose, so the key is made once per password
   and kept in memory — a page view must not pay for it. */
let cached: { password: string; secret: string; key: Promise<CryptoKey> } | null = null;

async function deriveKey(password: string, secret: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: ITERATIONS,
      salt: encoder.encode(`aura-admin-session-v2:${secret}`),
    },
    material,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign'],
  );
}

function signingKey(password: string): Promise<CryptoKey> {
  const secret = process.env.ADMIN_SESSION_SECRET?.trim() ?? '';
  if (!cached || cached.password !== password || cached.secret !== secret) {
    cached = { password, secret, key: deriveKey(password, secret) };
  }
  return cached.key;
}

async function signPayload(payload: string, password: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', await signingKey(password), encoder.encode(payload));
  return toHex(new Uint8Array(sig));
}

/** Create a session token valid for SESSION_HOURS from now. */
export async function createSessionToken(password: string): Promise<string> {
  const expiresAt = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  const id = toHex(crypto.getRandomValues(new Uint8Array(12)));
  const payload = `${expiresAt}.${id}`;
  return `${payload}.${await signPayload(payload, password)}`;
}

/** Tokens signed out on this instance, until they would have expired anyway. */
const revoked = new Map<string, number>();

export function revokeSessionToken(token: string | undefined): void {
  const [expires, id] = token?.split('.') ?? [];
  const expiresAt = Number(expires);
  if (!id || !Number.isFinite(expiresAt) || expiresAt < Date.now()) return;
  for (const [key, until] of revoked) if (until < Date.now()) revoked.delete(key);
  if (revoked.size < 1000) revoked.set(id, Math.min(expiresAt, Date.now() + SESSION_HOURS * 3_600_000));
}

/** Verify a token: intact signature, not expired and not signed out. */
export async function verifySessionToken(
  token: string | undefined,
  password: string | undefined,
): Promise<boolean> {
  if (!token || !password || token.length > 200) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expires, id, sig] = parts;
  const expiresAt = Number(expires);
  if (!/^\d{13}$/.test(expires) || expiresAt < Date.now()) return false;
  // Ours never outlive SESSION_HOURS; a later date is not one of ours.
  if (expiresAt > Date.now() + SESSION_HOURS * 3_600_000 + 60_000) return false;
  const expected = await signPayload(`${expires}.${id}`, password);
  return timingSafeEqualStr(sig, expected) && !revoked.has(id);
}

/* ---- Known browsers --------------------------------------------------------
   "This browser has signed in before." Not a session and no way in: it only
   gives the login its own count of wrong passwords (see attemptLogin). Signed
   with the same key, so changing the password forgets every browser. */

export const DEVICE_COOKIE = process.env.NODE_ENV === 'production' ? '__Secure-aura_known' : 'aura_known';
export const DEVICE_DAYS = 180;

export async function createDeviceToken(password: string): Promise<string> {
  const id = toHex(crypto.getRandomValues(new Uint8Array(12)));
  // The word keeps it from ever being taken for a session, or the other way round.
  const payload = `known.${Date.now() + DEVICE_DAYS * 86_400_000}.${id}`;
  return `${payload}.${await signPayload(payload, password)}`;
}

/** The browser's id, or null when the mark is missing, expired or not ours. */
export async function readDeviceToken(token: string | undefined, password: string): Promise<string | null> {
  const [, expires, id, sig] = /^known\.(\d{13})\.([0-9a-f]{24})\.([0-9a-f]{64})$/.exec(token ?? '') ?? [];
  if (!sig || Number(expires) < Date.now()) return null;
  return timingSafeEqualStr(sig, await signPayload(`known.${expires}.${id}`, password)) ? id : null;
}
