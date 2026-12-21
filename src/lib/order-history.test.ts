import { beforeEach, describe, expect, it } from 'vitest';
import { completeParkedOrder, parkOrder, readOrders } from './order-history';

beforeEach(() => localStorage.clear());

describe('order history', () => {
  it('files a parked order once, however often the page is refreshed', () => {
    parkOrder({ total: 10, currency: 'DKK', lines: [] });
    expect(completeParkedOrder('cs_1', 12, false)).toBe(true);
    expect(completeParkedOrder('cs_1', 12, true)).toBe(false);
    expect(readOrders()).toHaveLength(1);
    expect(readOrders()[0]).toMatchObject({ reference: 'cs_1', total: 12, status: 'Paid' });
  });
  it('ignores corrupted storage', () => {
    localStorage.setItem('aura:orders', '{not json');
    expect(readOrders()).toEqual([]);
  });
});
