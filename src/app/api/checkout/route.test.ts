// @vitest-environment node
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { siteConfig } from '@/config/site';
import { products } from '@/lib/data/products';
import { __resetRateLimits } from '@/lib/rate-limit';
import { POST } from './route';

/* The whole path from "Pay" to what the provider is asked to charge, with the
   provider's HTTP API replaced by a recorder. */

const sweater = products.find((p) => p.id === 'p-aria-knit')!;
const customer = {
  email: 'ada@example.com', firstName: 'Ada', lastName: 'Holm', address: 'Nørregade 1',
  city: 'Odense', postalCode: '5000', country: 'DK', note: 'Ring twice',
};
const line = { productId: sweater.id, color: 'Fog', size: 'M', quantity: 1 };

function order(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  return POST(
    new NextRequest('https://shop.test/api/checkout', {
      method: 'POST',
      headers: { host: 'shop.test', ...headers },
      body: JSON.stringify({ lines: [line], customer, ...body }),
    }),
  );
}

const original = { ...siteConfig.checkout };
let calls: { url: string; method: string; body: any }[];

beforeEach(() => {
  __resetRateLimits();
  calls = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    const raw = String(init.body ?? '');
    calls.push({ url, method: init.method ?? 'GET', body: raw.startsWith('{') ? JSON.parse(raw) : raw });
    if (url.includes('oauth2/token')) return Response.json({ access_token: 't' });
    if (url.includes('paypal.com')) return Response.json({ links: [{ rel: 'payer-action', href: 'https://paypal.test/go' }] });
    if (url.includes('mollie.com')) return Response.json({ id: 'tr_abc123', _links: { checkout: { href: 'https://mollie.test/go' } } });
    return Response.json({});
  });
});
afterEach(() => {
  Object.assign(siteConfig.checkout, original);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('POST /api/checkout', () => {
  it('charges the catalogue price whatever the client claims', async () => {
    siteConfig.checkout.provider = 'mollie';
    vi.stubEnv('MOLLIE_API_KEY', 'test_x');
    const res = await order({ lines: [{ ...line, price: 0.01, title: 'Hacked' }] });
    expect(await res.json()).toEqual({ url: 'https://mollie.test/go' });
    const total = sweater.price * (1 + siteConfig.checkout.taxRatePercent / 100);
    expect(Number(calls[0].body.amount.value)).toBeCloseTo(total, 2);
    expect(calls[0].body.description).toContain(`${sweater.title} (Fog / M)`);
  });

  it('gives Mollie the address, a webhook, and a return URL that can be verified', async () => {
    siteConfig.checkout.provider = 'mollie';
    vi.stubEnv('MOLLIE_API_KEY', 'test_x');
    await order({});
    expect(calls[0].body.metadata.shipTo).toBe('Ada Holm, Nørregade 1, 5000 Odense, DK');
    expect(JSON.stringify(calls[0].body.metadata).length).toBeLessThan(1000);
    expect(calls[0].body.webhookUrl).toBe('https://shop.test/api/webhooks/mollie');
    expect(calls[1]).toMatchObject({ method: 'PATCH', body: { redirectUrl: 'https://shop.test/checkout/success?payment=tr_abc123' } });
  });

  it.each(['WELCOME10', 'FREESHIP', undefined])('sends PayPal a breakdown that adds up (%s)', async (discountCode) => {
    siteConfig.checkout.provider = 'paypal';
    vi.stubEnv('PAYPAL_CLIENT_ID', 'a');
    vi.stubEnv('PAYPAL_CLIENT_SECRET', 'b');
    const cheap = products.find((p) => p.price < 60 && p.stock > 3 && !p.sizes && !p.digital)!;
    const res = await order({ lines: [{ productId: cheap.id, quantity: 1 }], discountCode });
    expect(res.status).toBe(200);
    const unit = calls[1].body.purchase_units[0];
    const v = (k: string) => Math.round(Number(unit.amount.breakdown[k].value) * 100);
    expect(Math.round(Number(unit.amount.value) * 100)).toBe(v('item_total') + v('shipping') + v('tax_total') - v('discount'));
    expect(unit.items).toHaveLength(1);
    expect(unit.shipping.address).toMatchObject({ country_code: 'DK', admin_area_2: 'Odense', postal_code: '5000' });
  });

  it('refuses an order with nowhere to send it', async () => {
    const res = await order({ customer: { ...customer, address: '' } });
    expect(res.status).toBe(400);
    expect((await res.json()).fields).toHaveProperty('address');
  });

  it('refuses rather than charging a total the buyer never saw', async () => {
    const res = await order({ expectedTotal: 1 });
    expect(res.status).toBe(409);
    expect(calls).toHaveLength(0);
  });

  it('only sends a buyer away without details when the provider collects them', async () => {
    siteConfig.checkout.provider = 'mollie';
    vi.stubEnv('MOLLIE_API_KEY', 'test_x');
    expect((await order({ express: true, customer: {} })).status).toBe(400);
  });

  it('puts everything needed to ship a bank-transfer order in the message', async () => {
    siteConfig.checkout.provider = 'invoice';
    vi.stubEnv('NOTIFY_WEBHOOK_URL', 'https://hook.test');
    expect(await (await order({})).json()).toMatchObject({ placed: true, delivered: true });
    expect(calls[0].body.data).toMatchObject({
      Customer: customer.email,
      'Ship to': 'Ada Holm, Nørregade 1, 5000 Odense, DK',
      Note: 'Ring twice',
    });
    expect(calls[0].body.data['Item 1']).toContain('(Fog / M)');
  });

  it('does not claim an order was placed when nobody received it', async () => {
    siteConfig.checkout.provider = 'invoice';
    vi.stubEnv('NOTIFY_WEBHOOK_URL', 'https://hook.test');
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect((await order({})).status).toBe(502);
  });

  it('rejects other origins and runaway clients', async () => {
    expect((await order({}, { origin: 'https://evil.test' })).status).toBe(403);
    let last = 200;
    for (let i = 0; i < 21; i++) last = (await order({})).status;
    expect(last).toBe(429);
  });
});
