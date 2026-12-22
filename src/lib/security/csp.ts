import type { AnalyticsConfig } from '../../config/settings-schema';

/* ==========================================================================
   CONTENT SECURITY POLICY — what a page of this store may load.

   Two policies, because the two halves of the app are built differently:

     storefront  Pages are static, so they cannot carry a per-request nonce.
                 Inline scripts stay allowed (Next.js streams the page through
                 them), but nothing can be loaded from, or sent to, any host
                 except this one and the analytics provider you chose.
     admin       Rendered per request, so every script needs that request's
                 nonce. An injected <script> does not run at all.

   No imports beyond types: next.config.ts reads this file too.
   ========================================================================== */

type Analytics = Pick<AnalyticsConfig, 'provider' | 'siteId' | 'scriptUrl'>;

/** Hosts the chosen analytics provider loads from and reports to. */
export function analyticsHosts(analytics: Analytics | undefined): { script: string[]; connect: string[] } {
  if (!analytics || !analytics.siteId?.trim()) return { script: [], connect: [] };

  // A custom script URL (self-hosted, or a proxy) replaces the default host.
  const custom = originOf(analytics.scriptUrl);
  switch (analytics.provider) {
    case 'plausible': {
      const host = custom ?? 'https://plausible.io';
      return { script: [host], connect: [host] };
    }
    case 'umami': {
      const host = custom ?? 'https://cloud.umami.is';
      return { script: [host], connect: custom ? [host] : [host, 'https://api-gateway.umami.dev'] };
    }
    case 'ga4':
      return {
        script: [custom ?? 'https://www.googletagmanager.com'],
        connect: [
          'https://www.google-analytics.com',
          'https://*.google-analytics.com',
          'https://*.analytics.google.com',
          'https://www.googletagmanager.com',
          ...(custom ? [custom] : []),
        ],
      };
    default:
      return { script: [], connect: [] };
  }
}

function originOf(url: string | undefined): string | null {
  if (!url || !/^https:\/\//i.test(url.trim())) return null;
  try {
    return new URL(url.trim()).origin;
  } catch {
    return null;
  }
}

function serialize(directives: Record<string, string[]>): string {
  return Object.entries(directives)
    .map(([name, values]) => [name, ...values].join(' ').trim())
    .join('; ');
}

const SHARED: Record<string, string[]> = {
  'default-src': ["'self'"],
  'base-uri': ["'self'"],
  'object-src': ["'none'"],
  'frame-ancestors': ["'none'"],
  'form-action': ["'self'"],
  // Product photos may live anywhere, but only over https.
  'img-src': ["'self'", 'data:', 'blob:', 'https:'],
  'media-src': ["'self'", 'https:'],
  'font-src': ["'self'", 'data:'],
  // React writes style attributes, and the accent colour is an inline <style>.
  'style-src': ["'self'", "'unsafe-inline'"],
  'manifest-src': ["'self'"],
  'worker-src': ["'self'", 'blob:'],
};

export function storefrontCsp({ analytics, dev = false }: { analytics?: Analytics; dev?: boolean }): string {
  const hosts = analyticsHosts(analytics);
  return serialize({
    ...SHARED,
    // In development React needs eval for its overlay, and a new analytics
    // provider picked in the studio should work before the server restarts.
    'script-src': ["'self'", "'unsafe-inline'", ...(dev ? ["'unsafe-eval'", 'https:'] : hosts.script)],
    'connect-src': ["'self'", ...(dev ? ['ws:', 'wss:', 'https:'] : hosts.connect)],
  });
}

/** `hashes` are inline scripts known at build time, e.g. the no-flash one. */
export function adminCsp({
  nonce,
  hashes = [],
  dev = false,
}: {
  nonce: string;
  hashes?: string[];
  dev?: boolean;
}): string {
  return serialize({
    ...SHARED,
    'script-src': ["'self'", `'nonce-${nonce}'`, ...hashes.map((h) => `'sha256-${h}'`), "'strict-dynamic'", ...(dev ? ["'unsafe-eval'"] : [])],
    'connect-src': ["'self'", ...(dev ? ['ws:', 'wss:'] : [])],
  });
}
