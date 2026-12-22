import { describe, expect, it } from 'vitest';
import { fillAnnouncements } from './announcement';

describe('fillAnnouncements', () => {
  const items = [{ text: 'Free shipping over {freeShipping}', href: '/pages/shipping' }, { text: 'Easy returns' }];

  it('names the limit the checkout uses', () => {
    expect(fillAnnouncements(items, '$75').map((i) => i.text)).toEqual(['Free shipping over $75', 'Easy returns']);
    expect(fillAnnouncements(items, '$75')[0].href).toBe('/pages/shipping');
  });

  it('makes no offer the store doesn’t have', () => {
    expect(fillAnnouncements(items, null).map((i) => i.text)).toEqual(['Easy returns']);
  });
});
