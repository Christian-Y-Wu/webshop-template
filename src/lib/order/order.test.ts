import { describe, expect, it } from 'vitest';
import { getProduct } from '@/lib/data/products';
import { parseCustomer } from '@/lib/order/address';
import { MAX_LINES, priceCart } from '@/lib/order/price-cart';
import { isOrderReference, orderReference } from '@/lib/order/reference';
import { fromMetadata, packSummary, summarize, toMetadata, unpackSummary } from '@/lib/order/summary';
import { computeTotals } from '@/lib/order-totals';

const sweater = getProduct('aria-merino-sweater')!;
const wanted = { productId: sweater.id, color: 'Oat', size: 'M', quantity: 2 };

describe('priceCart — the server’s own look at a cart', () => {
  it('ignores prices and titles that come with the request', () => {
    const { lines, problems } = priceCart([{ ...wanted, price: 0.01, title: '<b>free</b>' }]);
    expect(problems).toEqual([]);
    expect(lines[0]).toMatchObject({ price: sweater.price, title: sweater.title, quantity: 2 });
  });

  it('says what is wrong instead of guessing', () => {
    const problem = (over: object) => priceCart([{ ...wanted, ...over }]).problems[0]?.code;
    expect(problem({ productId: 'nope' })).toBe('unavailable');
    expect(problem({ productId: '__proto__' })).toBe('unavailable');
    expect(problem({ size: 'XXXXL' })).toBe('option');
    expect(problem({ size: undefined })).toBe('option');
  });

  it.each([[-1], [0], [1.5], ['2'], [Number.NaN], [1e9], [null]])('never lets a quantity of %s lower the total', (quantity) => {
    const { lines } = priceCart([{ ...wanted, quantity }]);
    for (const l of lines) {
      expect(Number.isInteger(l.quantity)).toBe(true);
      expect(l.quantity).toBeGreaterThan(0);
      expect(l.quantity).toBeLessThanOrEqual(Math.min(99, sweater.stock));
    }
  });

  it('can’t be split into lines to get past the stock', () => {
    const { lines } = priceCart(Array.from({ length: 40 }, () => ({ ...wanted, quantity: 99 })));
    expect(lines.reduce((sum, l) => sum + l.quantity, 0)).toBeLessThanOrEqual(sweater.stock);
  });

  it('takes anything without falling over', () => {
    for (const input of [null, undefined, 'x', {}, [null], [[]], [{}]]) expect(priceCart(input).lines).toEqual([]);
    expect(priceCart(Array.from({ length: MAX_LINES * 3 }, () => wanted)).lines.length).toBeLessThanOrEqual(MAX_LINES);
  });
});

describe('parseCustomer', () => {
  const buyer = { email: 'a@b.dk', name: 'Ana', line1: 'Street 1', city: 'Aarhus', postalCode: '8000', country: 'DK' };

  it('accepts a full address', () => {
    const { customer, missing } = parseCustomer(buyer, 'ship');
    expect(missing).toEqual([]);
    expect(customer.address).toMatchObject({ line1: 'Street 1', country: 'DK' });
  });

  it('names every missing field, and only asks for what the order needs', () => {
    expect(parseCustomer({}, 'ship').missing.sort()).toEqual(['city', 'country', 'email', 'line1', 'name', 'postalCode']);
    expect(parseCustomer({ email: 'a@b.dk', name: 'Ana' }, 'pickup').missing).toEqual([]);
    expect(parseCustomer({ ...buyer, country: 'IE', postalCode: '' }, 'ship').missing).toEqual([]);
    expect(parseCustomer({ ...buyer, country: 'XX' }, 'ship').missing).toEqual(['country']);
    expect(parseCustomer({ ...buyer, country: 'US' }, 'ship').missing).toEqual(['region']);
    expect(parseCustomer({ ...buyer, country: 'US', region: 'NY' }, 'ship').missing).toEqual([]);
  });

  it('can’t smuggle headers into an email', () => {
    const { customer } = parseCustomer({ ...buyer, name: 'Ana\r\nBcc: everyone@x.y' }, 'ship');
    expect(customer.name).not.toMatch(/[\r\n]/);
    expect(parseCustomer({ ...buyer, email: 'a@b.dk\nBcc: x@y.z' }, 'ship').missing).toContain('email');
  });
});

describe('an order travelling through the payment provider', () => {
  const { lines } = priceCart([wanted]);
  const { customer } = parseCustomer(
    { email: 'a@b.dk', name: 'Ana Ø', line1: 'Street 1', city: 'Aarhus', postalCode: '8000', country: 'DK', note: 'Ring “twice”\nplease' },
    'ship',
  );
  const order = {
    reference: orderReference(),
    lines,
    totals: computeTotals(lines, 'WELCOME10', { country: 'DK', method: 'ship' }),
    currency: 'USD',
    method: 'ship' as const,
    customer,
    locale: 'da',
    origin: 'https://shop.example',
  };

  it('comes back exactly as it went', () => {
    const summary = summarize(order, 'stripe', 'paid');
    const metadata = toMetadata(packSummary(summary))!;
    for (const value of Object.values(metadata)) expect(value.length).toBeLessThanOrEqual(500);
    expect(unpackSummary(fromMetadata(metadata), 'stripe', 'paid')).toEqual(summary);
  });

  it('is refused, not guessed at, when it is damaged', () => {
    expect(unpackSummary('{"r":', 'stripe', 'paid')).toBeNull();
    expect(unpackSummary('null', 'stripe', 'paid')).toBeNull();
    expect(unpackSummary('{}', 'stripe', 'paid')).toBeNull();
    expect(toMetadata('x'.repeat(500 * 41))).toBeNull();
  });

  it('has a reference nobody can count their way to', () => {
    const many = new Set(Array.from({ length: 500 }, () => orderReference()));
    expect(many.size).toBe(500);
    for (const r of many) expect(isOrderReference(r)).toBe(true);
    expect(isOrderReference('1')).toBe(false);
  });
});
