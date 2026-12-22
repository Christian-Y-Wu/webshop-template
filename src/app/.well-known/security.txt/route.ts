import { siteConfig } from '@/config/site';
import { siteUrl } from '@/lib/site-url';

/* /.well-known/security.txt (RFC 9116) — where to report a security problem.
   Someone who finds a hole looks here first; without it they give up, or post
   it in public. Expires is required, and is a year from the latest build. */

export const dynamic = 'force-static';

export function GET() {
  const expires = new Date();
  expires.setUTCFullYear(expires.getUTCFullYear() + 1);
  return new Response(
    [
      `Contact: mailto:${siteConfig.email}`,
      `Expires: ${expires.toISOString().slice(0, 10)}T00:00:00.000Z`,
      `Preferred-Languages: ${[...new Set(['en', siteConfig.defaultLanguage])].join(', ')}`,
      `Canonical: ${siteUrl}/.well-known/security.txt`,
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
}
