import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { siteConfig } from '@/config/site';
import { applyDiscount, checkDiscount, findDiscount, isExpired } from '@/lib/discounts';

describe('findDiscount', () => {
  it('finds a configured code case-insensitively', () => {
    expect(findDiscount('welcome10')?.code).toBe('WELCOME10');
    expect(findDiscount('  WELCOME10  ')?.code).toBe('WELCOME10');
  });

  it('returns undefined for an unknown or empty code', () => {
    expect(findDiscount('not-a-real-code')).toBeUndefined();
    expect(findDiscount('')).toBeUndefined();
  });
});

describe('applyDiscount', () => {
  it('passes subtotal and shipping through unchanged when there is no discount', () => {
    const result = applyDiscount(100, 10, undefined);
    expect(result).toEqual({ subtotal: 100, shipping: 10, discountAmount: 0, total: 110 });
  });

  it('takes a percentage off the subtotal only, leaving shipping untouched', () => {
    const result = applyDiscount(100, 10, { code: 'X', description: '', kind: 'percent', value: 20 });
    expect(result.discountAmount).toBe(20);
    expect(result.shipping).toBe(10);
    expect(result.total).toBe(90);
  });

  it('zeroes shipping for a freeShipping discount without also taking it off the goods', () => {
    const result = applyDiscount(100, 10, { code: 'X', description: '', kind: 'freeShipping' });
    expect(result.shipping).toBe(0);
    expect(result.discountAmount).toBe(0);
    expect(result.total).toBe(100);
  });

  it('takes a fixed amount off, but never more than the goods cost', () => {
    const fixed = { code: 'X', description: '', kind: 'fixed' as const, value: 30 };
    expect(applyDiscount(100, 10, fixed).total).toBe(80);
    expect(applyDiscount(20, 10, fixed)).toMatchObject({ discountAmount: 20, total: 10 });
  });

  it('never returns a negative total for a >100% edge case', () => {
    const result = applyDiscount(50, 0, { code: 'X', description: '', kind: 'percent', value: 150 });
    expect(result.total).toBe(0);
  });
});

describe('checkDiscount', () => {
  const code = { code: 'BIG', description: '', kind: 'percent' as const, value: 10, minSubtotal: 50, expiresAt: '2027-01-31' };
  beforeEach(() => void siteConfig.discountCodes.push(code));
  afterEach(() => void siteConfig.discountCodes.pop());
  const inTime = new Date('2027-01-31T20:00:00Z');

  it('works on the last day and stops after it', () => {
    expect(checkDiscount('big', 60, inTime).ok).toBe(true);
    expect(isExpired(code, new Date('2027-02-01T00:00:00Z'))).toBe(true);
    expect(checkDiscount('big', 60, new Date('2027-02-01T00:00:00Z'))).toEqual({ ok: false, reason: 'expired' });
  });
  it('reports the minimum order', () => {
    expect(checkDiscount('big', 49, inTime)).toMatchObject({ ok: false, reason: 'minimum', minimum: 50 });
  });
});
