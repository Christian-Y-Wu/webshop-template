// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getProduct } from '@/lib/data/products';
import type { Order } from '@/lib/payments';

/* The public API, called the way a browser does — and the way it shouldn't be. */

const startCheckout = vi.hoisted(() => vi.fn());
vi.mock('@/lib/payments', () => ({ startCheckout }));

import { POST as checkout } from '@/app/api/checkout/route';
import { POST as withdraw } from '@/app/api/withdrawal/route';
import { POST as contact } from '@/app/api/contact/route';
import { POST as stripeWebhook } from '@/app/api/webhooks/stripe/route';
import { POST as mollieWebhook } from '@/app/api/webhooks/mollie/route';
import { PUT as saveConfig } from '@/app/api/admin/config/route';

const HOST = 'https://shop.example';
let visitor = 0;
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`${HOST}${path}`, {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'content-type': 'application/json', origin: HOST, 'x-real-ip': `203.0.113.${visitor}`, 'x-forwarded-for': `203.0.113.${visitor}`, ...headers },
  });

const sweater = getProduct('aria-merino-sweater')!;
const order = {
  lines: [{ productId: sweater.id, color: 'Oat', size: 'M', quantity: 1, price: 0.01 }],
  customer: { email: 'a@b.dk', name: 'Ana', line1: 'Street 1', city: 'Aarhus', postalCode: '8000', country: 'DK' },
};

beforeEach(() => {
  visitor += 1;
  startCheckout.mockReset().mockResolvedValue({ kind: 'redirect', url: 'https://pay.example/x' });
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('POST /api/checkout', () => {
  it('charges the catalogue’s price, not the request’s', async () => {
    const res = await checkout(post('/api/checkout', order));
    expect(res.status).toBe(200);
    const sent = startCheckout.mock.calls[0][0] as Order;
    expect(sent.lines[0].price).toBe(sweater.price);
    expect(sent.totals.total).toBeGreaterThanOrEqual(sweater.price);
    expect(sent.origin).toBe(HOST);
  });

  it('charges nobody a total they haven’t seen', async () => {
    const res = await checkout(post('/api/checkout', { ...order, expectedTotal: 0.01 }));
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ error: 'total_changed' });
    expect(startCheckout).not.toHaveBeenCalled();
  });

  it('refuses other websites, empty carts, missing details and junk', async () => {
    expect((await checkout(post('/api/checkout', order, { origin: 'https://evil.example' }))).status).toBe(403);
    expect((await checkout(post('/api/checkout', { ...order, lines: [] }))).status).toBe(400);
    expect((await checkout(post('/api/checkout', { lines: order.lines }))).status).toBe(400);
    expect((await checkout(post('/api/checkout', '{'))).status).toBe(400);
    expect((await checkout(post('/api/checkout', { ...order, pad: 'x'.repeat(100_000) }))).status).toBe(413);
    expect(startCheckout).not.toHaveBeenCalled();
  });

  it('takes a wallet order without an address, and ignores one that is sent along', async () => {
    const lines = order.lines;
    expect((await checkout(post('/api/checkout', { lines, express: true }))).status).toBe(200);
    await checkout(post('/api/checkout', { ...order, express: true }));
    for (const [sent] of startCheckout.mock.calls as [Order][]) {
      expect(sent.express).toBe(true);
      expect(sent.customer.address).toBeUndefined();
      expect(sent.customer.email).toBe('');
    }
    // Only a real yes counts.
    expect((await checkout(post('/api/checkout', { lines, express: 'yes' }))).status).toBe(400);
  });

  it('slows down someone trying stolen cards', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 60; i++) statuses.push((await checkout(post('/api/checkout', order))).status);
    expect(statuses[0]).toBe(200);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe('POST /api/withdrawal', () => {
  const form = { name: 'Ana', reference: '261222-AB12CD', email: 'a@b.dk' };

  it('takes a withdrawal and says when', async () => {
    const res = await withdraw(post('/api/withdrawal', form));
    expect(res.status).toBe(200);
    expect(Date.parse((await res.json()).receivedAt)).not.toBeNaN();
  });

  it('asks for what the law asks for, and no more', async () => {
    expect((await withdraw(post('/api/withdrawal', { ...form, name: '' }))).status).toBe(400);
    expect((await withdraw(post('/api/withdrawal', { ...form, email: 'x' }))).status).toBe(400);
  });

  it('doesn’t say "received" when nobody received it', async () => {
    vi.stubEnv('NOTIFY_WEBHOOK_URL', 'https://hooks.example/x');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await withdraw(post('/api/withdrawal', form))).status).toBe(502);
  });
});

describe('webhooks', () => {
  it('don’t exist until they are set up', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '');
    vi.stubEnv('MOLLIE_API_KEY', '');
    expect((await stripeWebhook(post('/api/webhooks/stripe', {}))).status).toBe(404);
    expect((await mollieWebhook(post('/api/webhooks/mollie', 'id=tr_abcdefgh'))).status).toBe(404);
  });

  it('Stripe: no order without Stripe’s signature', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_not_a_real_key');
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_not_a_real_secret');
    const event = { type: 'checkout.session.completed', data: { object: { id: 'cs_test_abcdefghijkl' } } };
    expect((await stripeWebhook(post('/api/webhooks/stripe', event))).status).toBe(400);
    expect((await stripeWebhook(post('/api/webhooks/stripe', event, { 'stripe-signature': 't=1,v1=00' }))).status).toBe(400);
  });

  it('Mollie: never puts what it was sent into a web address', async () => {
    vi.stubEnv('MOLLIE_API_KEY', 'test_not_a_real_key');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const id of ['../customers', 'tr_x/../../methods', 'https://evil.example'])
      await mollieWebhook(post('/api/webhooks/mollie', `id=${encodeURIComponent(id)}`));
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('one Mollie payment', () => {
  it('can’t be reported over and over', async () => {
    vi.stubEnv('MOLLIE_API_KEY', 'test_not_a_real_key');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 404 })));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      visitor += 1; // From a new address every time.
      statuses.push((await mollieWebhook(post('/api/webhooks/mollie', 'id=tr_repeated01'))).status);
    }
    expect(statuses.slice(0, 10)).not.toContain(429);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe('other doors', () => {
  it('the contact form refuses other websites', async () => {
    const body = { name: 'A', email: 'a@b.dk', message: 'Hello there' };
    expect((await contact(post('/api/contact', body, { origin: 'https://evil.example' }))).status).toBe(403);
  });

  it('nobody changes settings without signing in', async () => {
    vi.stubEnv('ADMIN_PASSWORD', 'correct-horse-battery');
    const res = await saveConfig(post('/api/admin/config', { settings: {} }));
    expect([401, 403, 404]).toContain(res.status);
  });
});
