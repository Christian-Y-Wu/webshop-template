import type { NextConfig } from 'next';
import storeSettings from './src/config/store-settings.json';
import type { StoreSettings } from './src/config/settings-schema';
import customProducts from './src/lib/data/custom-products.json';
import { storefrontCsp } from './src/lib/security/csp';

const dev = process.env.NODE_ENV === 'development';
const settings = storeSettings as StoreSettings;

/* ---- Security headers ------------------------------------------------------
   Sent with every response. The Content-Security-Policy for the storefront is
   built from your settings, so choosing an analytics provider allows its host
   and nobody else's. /admin has a stricter one of its own: src/proxy.ts. */
const securityHeaders = [
  // Never let browsers guess content types (blocks a class of XSS smuggling).
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // The store never needs to run inside someone else's <iframe> (clickjacking).
  { key: 'X-Frame-Options', value: 'DENY' },
  // Send only the origin cross-site — full URLs can leak search terms etc.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The storefront uses none of these device APIs.
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), browsing-topics=()',
  },
  // A page that opened this one (or was opened by it) can't reach into it.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
  // Enforce HTTPS for two years once seen over HTTPS (no-op during local dev).
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

/* ---- Product photos --------------------------------------------------------
   next/image only fetches from hosts it is told about — otherwise anyone could
   use your server to resize the whole internet. Hosts of the photos in your
   catalogue are added by themselves; name others here. A photo from a host
   that isn't listed yet still shows, just without resizing (media-image.tsx). */
const imageHosts = [
  ...new Set([
    'images.unsplash.com',
    'picsum.photos',
    ...(customProducts as { images?: { src?: string }[]; colors?: { image?: string }[] }[]).flatMap((p) =>
      [...(p.images ?? []).map((i) => i.src), ...(p.colors ?? []).map((c) => c.image)].flatMap((src) => {
        const host = /^https:\/\/([a-z0-9.-]+)(?:[/?#]|$)/i.exec(src ?? '')?.[1];
        return host ? [host.toLowerCase()] : [];
      }),
    ),
  ]),
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Don't tell the world which framework, and so which advisories, to try.
  poweredByHeader: false,
  // No AGENTS.md written into your project every time the dev server starts.
  // Security updates arrive as pull requests instead (.github/dependabot.yml).
  agentRules: false,
  experimental: { agentUpgrade: false },
  env: { NEXT_PUBLIC_IMAGE_HOSTS: imageHosts.join(',') },
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: imageHosts.map((hostname) => ({ protocol: 'https' as const, hostname })),
  },
  async redirects() {
    // Where the feed was in the first release.
    return [{ source: '/feeds/google.xml', destination: '/feeds/products.xml', permanent: true }];
  },
  async headers() {
    return [
      { source: '/(.*)', headers: securityHeaders },
      {
        // Everything but the studio, which gets a policy per request.
        source: '/((?!admin(?:/|$)).*)',
        headers: [{ key: 'Content-Security-Policy', value: storefrontCsp({ analytics: settings.analytics as never, dev }) }],
      },
      // Belt-and-braces: even if a crawler ignores robots.txt, admin pages
      // and APIs tell it explicitly to stay out of the index.
      { source: '/admin/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      {
        source: '/api/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex' },
          { key: 'Cache-Control', value: 'no-store' },
          // No other site can load an answer from here as a script or image.
          { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;
