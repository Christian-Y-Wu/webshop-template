import { describe, expect, it } from 'vitest';
import { applyStoreSettings, siteDefaults } from './site';
import { formatMoney } from '@/lib/utils';

describe('currency rates', () => {
  it('shows the store currency at exactly the price that is charged', () => {
    const dk = applyStoreSettings(siteDefaults, { defaultCurrency: 'DKK', currencyCodes: ['USD', 'EUR', 'DKK'] });
    const dkk = dk.currencies.find((c) => c.code === 'DKK')!;
    expect(dkk.rate).toBe(1);
    expect(formatMoney(128, dkk)).toContain('128');
  });
  it('converts the others from it', () => {
    const dk = applyStoreSettings(siteDefaults, { defaultCurrency: 'DKK', currencyCodes: ['USD', 'DKK'] });
    expect(dk.currencies.find((c) => c.code === 'USD')!.rate).toBeCloseTo(1 / 6.9, 6);
  });
  it('leaves a USD store as it was', () => {
    expect(applyStoreSettings(siteDefaults, {}).currencies.find((c) => c.code === 'EUR')!.rate).toBeCloseTo(0.92, 6);
  });
});
