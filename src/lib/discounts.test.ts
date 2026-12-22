import { describe, expect, it } from 'vitest';
import { applyDiscount, discountProblem, findDiscount } from '@/lib/discounts';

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

describe('discountProblem', () => {
  const line = [{ price: 40, quantity: 2, collections: ['bags'] }];
  const at = (day: string) => new Date(`${day}T12:00:00Z`);

  it('knows the dates, both ends included', () => {
    const code = { code: 'X', description: '', kind: 'percent' as const, value: 10, startsAt: '2027-01-10', endsAt: '2027-01-20' };
    expect(discountProblem(code, line, at('2027-01-09'))).toBe('not_started');
    expect(discountProblem(code, line, at('2027-01-10'))).toBeUndefined();
    expect(discountProblem(code, line, at('2027-01-20'))).toBeUndefined();
    expect(discountProblem(code, line, at('2027-01-21'))).toBe('expired');
  });

  it('checks the minimum and the collection', () => {
    const base = { code: 'X', description: '', kind: 'percent' as const, value: 10 };
    expect(discountProblem({ ...base, minSubtotal: 81 }, line)).toBe('minimum');
    expect(discountProblem({ ...base, minSubtotal: 80 }, line)).toBeUndefined();
    expect(discountProblem({ ...base, collection: 'ceramics' }, line)).toBe('no_match');
    expect(discountProblem(undefined, line)).toBe('unknown');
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

  it('zeroes shipping for a freeShipping discount without counting it twice', () => {
    const result = applyDiscount(100, 10, { code: 'X', description: '', kind: 'freeShipping' });
    expect(result.shipping).toBe(0);
    expect(result.discountAmount).toBe(0);
    expect(result.total).toBe(100);
  });

  it('takes a fixed amount off, but never more than the items it covers', () => {
    const code = { code: 'X', description: '', kind: 'fixed' as const, value: 30 };
    expect(applyDiscount(100, 10, code).total).toBe(80);
    expect(applyDiscount(100, 10, code, 20)).toMatchObject({ discountAmount: 20, total: 90 });
    expect(applyDiscount(20, 10, code)).toMatchObject({ discountAmount: 20, total: 10 });
  });

  it('never returns a negative total for a >100% edge case', () => {
    const result = applyDiscount(50, 0, { code: 'X', description: '', kind: 'percent', value: 150 });
    expect(result.total).toBe(0);
  });
});
