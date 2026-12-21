import { afterEach, describe, expect, it } from 'vitest';
import { siteConfig } from '@/config/site';
import { computeTotals } from './order-totals';

/* The checkout page and the payment providers both call computeTotals, and the
   server recomputes it before charging anything — so a bug here is a bug in
   what the customer is actually charged. */

const line = (price: number, quantity = 1) => ({ price, quantity });

describe('computeTotals', () => {
  it('sums the lines', () => {
    const { subtotal } = computeTotals([line(20, 2), line(5, 3)]);
    expect(subtotal).toBe(55);
  });

  it('charges flat shipping below the free-shipping threshold', () => {
    const under = computeTotals([line(siteConfig.freeShippingThreshold - 1)]);
    expect(under.shipping).toBe(siteConfig.checkout.shippingFlatRate);
  });

  it('gives free shipping at and above the threshold', () => {
    const at = computeTotals([line(siteConfig.freeShippingThreshold)]);
    expect(at.shipping).toBe(0);
  });

  it('charges no shipping on an empty cart', () => {
    expect(computeTotals([])).toMatchObject({ subtotal: 0, shipping: 0, total: 0 });
  });

  it('applies tax to the discounted subtotal, not the original', () => {
    const rate = siteConfig.checkout.taxRatePercent / 100;
    const { tax, discountAmount, subtotal } = computeTotals([line(100)], 'WELCOME10');
    expect(discountAmount).toBeGreaterThan(0);
    expect(tax).toBeCloseTo((subtotal - discountAmount) * rate, 6);
  });

  it('ignores a discount code that does not exist', () => {
    const { discountAmount, discountCode } = computeTotals([line(100)], 'NOT-A-REAL-CODE');
    expect(discountAmount).toBe(0);
    expect(discountCode).toBeUndefined();
  });

  it('reports the canonical code, not the casing the shopper typed', () => {
    const { discountCode } = computeTotals([line(100)], 'welcome10');
    expect(discountCode).toBe('WELCOME10');
  });

  it('adds up: total = subtotal − discount + shipping + tax', () => {
    const t = computeTotals([line(40, 2)], 'FREESHIP');
    expect(t.total).toBeCloseTo(t.subtotal - t.discountAmount + t.shipping + t.tax, 6);
  });

  it('free shipping takes off the shipping once, not twice', () => {
    const plain = computeTotals([line(40)]);
    const free = computeTotals([line(40)], 'FREESHIP');
    expect(plain.shipping).toBeGreaterThan(0);
    expect(free.discountCode).toBe('FREESHIP');
    expect(plain.total - free.total).toBeCloseTo(plain.shipping, 6);
  });

  it('charges no shipping when everything is digital', () => {
    expect(computeTotals([{ ...line(10), digital: true }]).shipping).toBe(0);
    expect(computeTotals([{ ...line(10), digital: true }, line(10)]).shipping).toBeGreaterThan(0);
  });

  it('always adds up to the cent, as PayPal and Mollie require', () => {
    const cents = (n: number) => Math.round(n * 100);
    for (const price of [0.01, 9.99, 12.95, 33.33, 19.9, 74.99]) {
      for (const qty of [1, 3, 7]) {
        for (const code of [undefined, 'WELCOME10', 'FREESHIP']) {
          const t = computeTotals([line(price, qty)], code);
          for (const part of [t.subtotal, t.discountAmount, t.shipping, t.tax, t.total]) {
            expect(part).toBe(cents(part) / 100);
          }
          expect(cents(t.total)).toBe(cents(t.subtotal) - cents(t.discountAmount) + cents(t.shipping) + cents(t.tax));
        }
      }
    }
  });

  it('never returns a negative total', () => {
    const t = computeTotals([line(10)], 'WELCOME10');
    expect(t.total).toBeGreaterThanOrEqual(0);
  });
});

describe('prices that include VAT', () => {
  const { taxIncluded, taxRatePercent } = siteConfig.checkout;
  afterEach(() => void Object.assign(siteConfig.checkout, { taxIncluded, taxRatePercent }));

  it('reports the tax without adding it', () => {
    Object.assign(siteConfig.checkout, { taxIncluded: true, taxRatePercent: 25 });
    const t = computeTotals([line(100)]);
    expect(t).toMatchObject({ tax: 20, total: 100, taxIncluded: true });
  });
});
