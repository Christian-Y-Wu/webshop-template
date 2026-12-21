// @vitest-environment node
import { NextRequest } from 'next/server';
import Stripe from 'stripe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST as molliePost } from './mollie/route';
import { POST as stripePost } from './stripe/route';

let sent: any[];
let payment: Record<string, unknown>;

beforeEach(() => {
  sent = [];
  payment = {};
  vi.stubEnv('NOTIFY_WEBHOOK_URL', 'https://hook.test');
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (String(url).startsWith('https://hook.test')) sent.push(JSON.parse(String(init.body)));
    return Response.json(payment);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const post = (body: string, headers: Record<string, string> = {}) =>
  new NextRequest('https://shop.test/api/webhooks/x', { method: 'POST', body, headers });

describe('Stripe webhook', () => {
  const secret = 'whsec_test';
  const event = (over = {}) =>
    JSON.stringify({
      id: 'evt_1', object: 'event', type: 'checkout.session.completed',
      data: { object: {
        id: 'cs_test_1234567890', object: 'checkout.session', payment_status: 'paid', currency: 'dkk', amount_total: 12800,
        customer_details: { email: 'ada@example.com' }, metadata: { ship_to: 'Ada, Odense', note: '' }, ...over,
      } },
    });
  const sign = (payload: string) => ({
    'stripe-signature': new Stripe('sk_test_x').webhooks.generateTestHeaderString({ payload, secret }),
  });
  beforeEach(() => {
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x');
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', secret);
  });

  it('emails a paid order', async () => {
    expect((await stripePost(post(event(), sign(event())))).status).toBe(200);
    expect(sent[0]).toMatchObject({ kind: 'order', replyTo: 'ada@example.com' });
    expect(sent[0].data).toMatchObject({ Total: '128.00 DKK', 'Ship to': 'Ada, Odense' });
  });
  it('ignores a forged or tampered call', async () => {
    expect((await stripePost(post(event(), { 'stripe-signature': 't=1,v1=bad' }))).status).toBe(400);
    expect((await stripePost(post(event({ amount_total: 1 }), sign(event())))).status).toBe(400);
    expect(sent).toHaveLength(0);
  });
  it('waits until a slow payment method has paid', async () => {
    const body = event({ payment_status: 'unpaid' });
    expect((await stripePost(post(body, sign(body)))).status).toBe(200);
    expect(sent).toHaveLength(0);
  });
});

describe('Mollie webhook', () => {
  beforeEach(() => vi.stubEnv('MOLLIE_API_KEY', 'test_x'));
  const paid = { id: 'tr_abc123', status: 'paid', amount: { value: '128.00', currency: 'DKK' }, metadata: { email: 'a@b.dk', items: '1× Sweater', shipTo: 'Ada' } };

  it('emails a paid order from Mollie’s own data', async () => {
    payment = paid;
    expect((await molliePost(post('id=tr_abc123'))).status).toBe(200);
    expect(sent[0].data).toMatchObject({ Total: '128.00 DKK', 'Item 1': '1× Sweater' });
  });
  it.each([
    ['an unpaid payment', { ...paid, status: 'failed' }],
    ['a refund of an old order', { ...paid, amountRefunded: { value: '10.00' } }],
  ])('stays quiet about %s', async (_n, p) => {
    payment = p;
    await molliePost(post('id=tr_abc123'));
    expect(sent).toHaveLength(0);
  });
  it('never looks up something that isn’t a payment id', async () => {
    await molliePost(post('id=../customers'));
    expect(sent).toHaveLength(0);
  });
});
