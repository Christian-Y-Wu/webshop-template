import { beforeEach, describe, expect, it, vi } from 'vitest';
import { completeParkedOrder, forgetOrders, parkOrder, readOrders, recordOrder } from './order-history';

vi.mock('@/config/site', () => ({ siteConfig: { features: { accounts: true } } }));

beforeEach(() => localStorage.clear());

describe('order history', () => {
  it('files a parked order once, however often the page is refreshed', () => {
    parkOrder({ total: 10, currency: 'DKK', lines: [] });
    expect(readOrders()).toEqual([]);
    completeParkedOrder('cs_1', 12, false);
    completeParkedOrder('cs_1', 12, true);
    expect(readOrders()).toHaveLength(1);
    expect(readOrders()[0]).toMatchObject({ reference: 'cs_1', total: 12, status: 'Paid' });
  });

  it('files nothing for a success page opened by hand', () => {
    completeParkedOrder('cs_2', 12, true);
    expect(readOrders()).toEqual([]);
  });

  it('ignores corrupted storage, and forgets when asked', () => {
    localStorage.setItem('aura:orders', '{not json');
    expect(readOrders()).toEqual([]);
    localStorage.setItem('aura:orders', '[null, {"reference": 1}, {"reference": "x"}]');
    expect(readOrders()).toEqual([]);
    recordOrder({ reference: 'a', placedAt: '2026-12-22T00:00:00Z', total: 1, currency: 'DKK', lines: [], status: 'Paid' });
    expect(readOrders()).toHaveLength(1);
    forgetOrders();
    expect(localStorage).toHaveLength(0);
  });
});
