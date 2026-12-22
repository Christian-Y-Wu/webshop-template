import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { SESSION_HOURS, createSessionToken, revokeSessionToken, verifySessionToken } from '@/lib/admin/session';
import { clearFailedLogins, loginBlocked, recordFailedLogin } from '@/lib/admin/auth';
import { withoutLinks } from '@/lib/form-submission';
import { escapeHtml, signWebhook } from '@/lib/notify';
import { confirmation } from '@/lib/order/deliver';
import { __resetRateLimits } from '@/lib/rate-limit';
import { adminCsp, analyticsHosts, storefrontCsp } from '@/lib/security/csp';
import { fromStore, publicOrigin, readJson } from '@/lib/security/request';
import { isSafeHref, safeAdminPath } from '@/lib/security/urls';
import { xml } from '@/lib/xml';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('links', () => {
  it.each(['', '/cart', '#faq', 'https://example.com/a?b=c', 'mailto:a@b.dk', 'tel:+4512345678'])('allows %s', (href) =>
    expect(isSafeHref(href)).toBe(true));

  it.each([
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'java\nscript:alert(1)',
    'data:text/html,<script>', 'vbscript:x', '//evil.example', '/\\evil.example', '/\t/evil.example',
    'http://example.com', 'https://bank.example@evil.example', 'https://',
  ])('refuses %s', (href) => expect(isSafeHref(href)).toBe(false));

  it('only sends an admin back into the studio', () => {
    expect(safeAdminPath('/admin/products?x=1')).toBe('/admin/products?x=1');
    for (const next of [null, '', '//evil.example', '/adminevil', '/admin/../cart', '/admin/login', 'https://evil.example/admin', '/\\evil'])
      expect(safeAdminPath(next)).toBe('/admin');
  });
});

describe('admin session', () => {
  const password = 'correct-horse-battery';

  it('accepts its own token and nothing else', async () => {
    const token = await createSessionToken(password);
    expect(await verifySessionToken(token, password)).toBe(true);
    expect(await verifySessionToken(token, 'another password')).toBe(false);
    expect(await verifySessionToken(token, undefined)).toBe(false);
    expect(await verifySessionToken(`${token}0`, password)).toBe(false);
    const [expires, id, sig] = token.split('.');
    expect(await verifySessionToken(`${Number(expires) + 1000}.${id}.${sig}`, password)).toBe(false);
    for (const bad of [undefined, '', '..', 'a.b.c', 'x'.repeat(5000)]) expect(await verifySessionToken(bad, password)).toBe(false);
  });

  it('ends with the working day', async () => {
    vi.useFakeTimers();
    const token = await createSessionToken(password);
    vi.advanceTimersByTime(SESSION_HOURS * 3_600_000 - 1000);
    expect(await verifySessionToken(token, password)).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(await verifySessionToken(token, password)).toBe(false);
  });

  it('is dead after signing out, even if somebody copied it', async () => {
    const token = await createSessionToken(password);
    revokeSessionToken(token);
    expect(await verifySessionToken(token, password)).toBe(false);
  });
});

describe('content security policy', () => {
  it('lets no inline script run in the studio without its nonce', () => {
    const scripts = adminCsp({ nonce: 'abc' }).split('; ').find((d) => d.startsWith('script-src'))!;
    expect(scripts).toContain("'nonce-abc'");
    expect(scripts).not.toContain('unsafe-inline');
    expect(scripts).not.toContain('unsafe-eval');
  });

  it('opens for the chosen analytics host, and only when it is set up', () => {
    expect(storefrontCsp({})).not.toContain('plausible');
    expect(storefrontCsp({ analytics: { provider: 'plausible', siteId: 'x.dk' } as never })).toContain('https://plausible.io');
    expect(analyticsHosts({ provider: 'plausible', siteId: 'x', scriptUrl: "https://a.b/s.js; script-src *" } as never).script).toEqual(['https://a.b']);
    expect(storefrontCsp({})).toContain("frame-ancestors 'none'");
  });
});

describe('requests', () => {
  const from = (origin?: string, url = 'https://shop.example/api/checkout') =>
    new NextRequest(url, { method: 'POST', headers: origin ? { origin } : {} });

  it('only listens to its own pages', () => {
    expect(fromStore(from('https://shop.example'), { strict: true })).toBe(true);
    for (const origin of ['https://evil.example', 'https://shop.example.evil.example', 'null', 'https://shop.example:8443'])
      expect(fromStore(from(origin), { strict: true })).toBe(false);
    expect(fromStore(from(), { strict: true })).toBe(false);
  });

  it('sends buyers back to the configured domain, whatever Host says', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://shop.example');
    expect(publicOrigin(from(undefined, 'https://evil.example/api/checkout'))).toBe('https://shop.example');
  });

  it('stops reading a body that is too big', async () => {
    const post = (body: string) => readJson(new Request('https://x.y', { method: 'POST', body, headers: { 'content-type': 'application/json' } }), 100);
    expect(await post('{"a":1}')).toMatchObject({ ok: true, body: { a: 1 } });
    expect(await post(JSON.stringify({ a: 'x'.repeat(200) }))).toMatchObject({ ok: false, status: 413 });
    for (const body of ['[1]', 'null', '{', '"x"']) expect((await post(body)).ok).toBe(false);
  });
});

describe('guessing the admin password', () => {
  const from = (ip: string) => new NextRequest('https://shop.example/api/admin/login', { headers: { 'x-real-ip': ip, 'x-forwarded-for': ip } });
  const guess = (ip: string, times: number) => {
    for (let i = 0; i < times; i++) recordFailedLogin(from(ip));
  };
  afterEach(() => __resetRateLimits());

  it('stops one address after five', () => {
    guess('203.0.113.7', 4);
    expect(loginBlocked(from('203.0.113.7')).blocked).toBe(false);
    guess('203.0.113.7', 1);
    expect(loginBlocked(from('203.0.113.7')).blocked).toBe(true);
    clearFailedLogins(from('203.0.113.7'));
    expect(loginBlocked(from('203.0.113.7')).blocked).toBe(false);
  });

  it('gives each address fewer while many are guessing, but never shuts the owner out', () => {
    for (let i = 0; i < 80; i++) guess(`198.51.100.${i}`, 1);
    const owner = '203.0.113.9';
    expect(loginBlocked(from(owner)).blocked).toBe(false);
    guess(owner, 1); // A typo.
    expect(loginBlocked(from(owner)).blocked).toBe(false);
    guess(owner, 1);
    expect(loginBlocked(from(owner)).blocked).toBe(true);
  });

  it('sees one IPv6 connection as one visitor', () => {
    for (let i = 0; i < 5; i++) guess(`2001:db8:1:2::${i + 1}`, 1);
    expect(loginBlocked(from('2001:db8:1:2:aaaa::9')).blocked).toBe(true);
    expect(loginBlocked(from('2001:db8:1:3::1')).blocked).toBe(false);
  });
});

describe('text typed by a stranger, mailed from the store', () => {
  // What mail programs turn into a link by themselves.
  const linkable = /[^\s.]\.\p{L}|\d+\.\d+\.\d+|:\/\/|@/iu;

  it.each([
    'https://evil.example/login',
    'evil.example',
    'EVIL.cOm/pay',
    'evil.ex<ample',
    'evil.ex\u200bample',
    'evil\u3002example',
    'evil\uff0eexample',
    'ev<il.exam>ple/x',
    'hthttps://tps://evil.example',
    'someone@evil.example',
    'www.evil.example',
    '10.0.0.1/pay',
    'evil.xn--p1ai',
    '1.evil.example',
    'evil.рф',
  ])('%s is no link afterwards', (typed) => {
    expect(withoutLinks(`Pay at ${typed} now`)).not.toMatch(linkable);
  });

  it('leaves ordinary names and addresses readable', () => {
    for (const text of ['J. Smith', 'Søndergade 12, 3. tv.', '2.5 kg', 'Åse O’Brien-Müller', '李雷']) {
      expect(withoutLinks(text)).toBe(text);
    }
    expect(withoutLinks('J.Smith')).toBe('J. Smith');
  });

  it('is cleaned in the confirmation of a paid order too: a free one costs nothing to place', () => {
    const mail = confirmation({
      reference: '261222-AB12CD', provider: 'Nothing to pay', status: 'paid', currency: 'USD', lines: [], giftWrap: 0,
      discount: 0, shipping: 0, tax: 0, taxIncluded: false, total: 0, method: 'ship', email: 'victim@example.com',
      address: ['Your account is locked', 'https://evil.example/unlock', 'Aarhus'], locale: 'en',
    });
    expect(mail.text).not.toContain('evil.example');
    expect(mail.html).not.toContain('evil.example');
    expect(mail.text).toContain('Aarhus');
  });
});

describe('what leaves the store', () => {
  it('signs a webhook over the time and the body', () => {
    const at = 1_800_000_000_000;
    const signature = signWebhook('{"a":1}', 'secret', at);
    expect(signature).toMatch(/^t=1800000000,v1=[0-9a-f]{64}$/);
    expect(signWebhook('{"a":2}', 'secret', at)).not.toBe(signature);
    expect(signWebhook('{"a":1}', 'secret', at + 1000)).not.toBe(signature);
    expect(signature).not.toContain('secret');
  });

  it('escapes for HTML and XML', () => {
    expect(escapeHtml(`<img src=x onerror="a('b')">&`)).not.toMatch(/[<>"']/);
    expect(xml('a\u0000\u0008<b> & "c"\n')).toBe('a&lt;b&gt; &amp; &quot;c&quot;\n');
  });
});
