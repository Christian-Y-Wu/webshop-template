/* ==========================================================================
   LINK SAFETY — which addresses the store will put in an href or redirect to.

   Settings and products are data, and data ends up in href attributes. A link
   is only ever a path on this store, an https:// page, a mailto: or a tel:.
   Never javascript:, never data:, and never "//evil.example", which looks like
   a path and is another website.
   ========================================================================== */

const CONTROL = /[\u0000-\u0020\u007f\\]/;

/** A path on this store: one leading slash, no backslash, no whitespace. */
export function isOwnPath(value: string): boolean {
  return value.startsWith('/') && !value.startsWith('//') && !CONTROL.test(value);
}

export function isSafeHref(value: string): boolean {
  if (value === '') return true;
  if (isOwnPath(value)) return true;
  if (/^#[\w-]*$/.test(value)) return true;
  if (/^(mailto|tel):[^\s\\]+$/i.test(value)) return true;
  return isHttpsUrl(value);
}

export function isHttpsUrl(value: string): boolean {
  if (CONTROL.test(value) || !/^https:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    // "https://bank.example@evil.example" shows one host and opens another.
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

/** Where to go after signing in: an /admin path, or the studio's front page. */
export function safeAdminPath(next: string | null | undefined): string {
  if (!next || !isOwnPath(next)) return '/admin';
  const path = next.split(/[?#]/)[0];
  if (path.includes('..') || path.startsWith('/admin/login')) return '/admin';
  return path === '/admin' || path.startsWith('/admin/') ? next : '/admin';
}
