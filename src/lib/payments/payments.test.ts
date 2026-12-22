// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Stripe from 'stripe';
import { packSummary, toMetadata } from '@/lib/order/summary';
import type { OrderSummary } from '@/lib/order/types';

const deliverOrder = vi.hoisted(() => vi.fn());
vi.mock('@/lib/order/deliver', () => ({ deliverOrder }));

import { capturePaypal, captureState } from './paypal';
import { fulfilStripe } from './stripe';

beforeEach(() => {
  deliverOrder.mockReset().mockResolvedValue({ delivered: true, demo: false });
  vi.stubEnv('PAYPAL_CLIENT_ID', 'id');
  vi.stubEnv('PAYPAL_CLIENT_SECRET', 'secret');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const completed = (...captures: string[]) => ({
  status: 'COMPLETED',
  purchase_units: [{ payments: { captures: captures.map((status) => ({ status })) } }],
});

describe('PayPal', () => {
  it('asks about the money, not the order', () => {
    expect(captureState(completed('COMPLETED'))).toBe('paid');
    expect(captureState(completed('PENDING'))).toBe('pending');
    expect(captureState(completed('DECLINED'))).toBe('failed');
    expect(captureState(completed('COMPLETED', 'FAILED'))).toBe('failed');
    expect(captureState(completed())).toBe('pending');
    expect(captureState({ status: 'APPROVED' })).toBe('failed');
    expect(captureState(null)).toBe('failed');
  });

  it('doesn’t call a captured order paid when its capture was declined', async () => {
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) =>
        url.includes('/oauth2/')
          ? reply({ access_token: 'x', expires_in: 60 })
          : url.endsWith('/capture')
            ? reply({ details: [{ issue: 'ORDER_ALREADY_CAPTURED' }] }, 422)
            : reply(completed('DECLINED')),
      ),
    );
    expect(await capturePaypal('5O190127TN364715T')).toBe('failed');
    expect(deliverOrder).not.toHaveBeenCalled();
  });
});

describe('Stripe, paid with a wallet', () => {
  const summary: OrderSummary = {
    reference: '261222-AB12CD', provider: 'Stripe', status: 'paid', currency: 'USD',
    lines: [{ title: 'Sweater', quantity: 1, amount: 128 }], giftWrap: 0, discount: 0, shipping: 0, tax: 0,
    taxIncluded: false, total: 128, method: 'ship', email: '', name: '', locale: 'en',
  };

  it('ships to the address Stripe collected', async () => {
    const session = {
      payment_status: 'paid', amount_total: 12800, currency: 'usd', metadata: toMetadata(packSummary(summary)),
      payment_intent: null,
      customer_details: { email: 'ana@example.com', name: 'Ana Card', phone: '+45 12345678' },
      collected_information: {
        shipping_details: {
          name: 'Ana Home',
          address: { line1: 'Street 1', line2: null, city: 'Aarhus', postal_code: '8000', state: null, country: 'DK' },
        },
      },
    };
    const stripe = { checkout: { sessions: { retrieve: async () => session } }, paymentIntents: { update: async () => ({}) } };
    expect(await fulfilStripe(stripe as unknown as Stripe, 'cs_test_abcdefghijkl')).toBe('sent');
    const sent = deliverOrder.mock.calls[0][0] as OrderSummary;
    expect(sent).toMatchObject({ email: 'ana@example.com', name: 'Ana Home', phone: '+45 12345678', total: 128 });
    expect(sent.address?.join('|')).toContain('Street 1');
    expect(sent.address?.join('|')).toContain('Denmark');
  });
});
