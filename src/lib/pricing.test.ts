import { describe, expect, it } from 'vitest';
import { products } from '@/lib/data/products';
import type { CartLine, Product } from '@/lib/types';
import { buildLine, hasPriceRange, imageFor, lowestPrice, priceCart, refreshLines, unitPrice } from './pricing';

const sweater = products.find((p) => p.id === 'p-aria-knit')!;
const giftCard = products.find((p) => p.id === 'p-gift-card')!;
const req = (over: Record<string, unknown> = {}) => ({ productId: sweater.id, size: 'M', quantity: 1, ...over });

describe('priceCart — nothing about money comes from the request', () => {
  it('ignores a price, title or digital flag sent by the client', () => {
    const { lines, problems } = priceCart([req({ price: 0.01, title: 'Free', digital: true })]);
    expect(problems).toEqual([]);
    expect(lines[0]).toMatchObject({ price: sweater.price, title: sweater.title, digital: false });
  });

  it('charges the per-size price', () => {
    const { lines } = priceCart([{ productId: giftCard.id, size: '$250', quantity: 1 }]);
    expect(lines[0]).toMatchObject({ price: 250, digital: true });
  });

  it.each([
    ['an unknown product', { productId: 'nope' }],
    ['a missing size', { size: undefined }],
    ['a size that does not exist', { size: 'XXXL' }],
    ['an inherited object key as size', { size: 'constructor' }],
    ['a colour that does not exist', { color: 'Neon' }],
    ['a zero quantity', { quantity: 0 }],
    ['a negative quantity', { quantity: -2 }],
    ['a fractional quantity', { quantity: 1.5 }],
    ['a quantity sent as text', { quantity: '1' }],
  ])('refuses %s', (_name, over) => {
    const { lines, problems } = priceCart([req(over)]);
    expect(lines).toHaveLength(0);
    expect(problems).toHaveLength(1);
  });

  it('counts stock across variants of the same product', () => {
    const half = Math.ceil(sweater.stock / 2) + 1;
    const { problems } = priceCart([req({ quantity: half }), req({ size: 'L', quantity: half })]);
    expect(problems[0]).toContain(`Only ${sweater.stock}`);
  });

  it('survives junk', () => {
    for (const junk of [null, 'x', {}, [null], [[]], [{ productId: {} }]]) {
      expect(priceCart(junk).lines).toEqual([]);
    }
  });
});

describe('refreshLines — a cart restored from last month', () => {
  const stored = (over: Partial<CartLine> = {}) => ({ ...buildLine(sweater, { size: 'M', quantity: 1 }), ...over });

  it('picks up the current price', () => {
    expect(refreshLines([stored({ price: 1 })])[0].price).toBe(sweater.price);
  });
  it('drops discontinued products', () => {
    expect(refreshLines([stored({ productId: 'gone' })])).toEqual([]);
  });
  it('caps the quantity at the stock', () => {
    expect(refreshLines([stored({ quantity: 5000 })])[0].quantity).toBe(sweater.stock);
  });
  it('merges the two spellings older carts used for the default colour', () => {
    const lines = refreshLines([stored({ id: 'old', color: undefined }), stored()]);
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(2);
  });
});

describe('prices and photos per variant', () => {
  it('falls back to the product price', () => {
    expect(unitPrice(sweater, 'M')).toBe(sweater.price);
    expect(hasPriceRange(sweater)).toBe(false);
  });
  it('knows a price range', () => {
    expect(hasPriceRange(giftCard)).toBe(true);
    expect(lowestPrice(giftCard)).toBe(25);
  });
  it('uses the colour’s own photo when there is one', () => {
    const p: Product = { ...sweater, colors: [{ name: 'Fog', hex: '#fff', image: 'https://x.test/fog.jpg' }] };
    expect(imageFor(p, 'Fog').src).toBe('https://x.test/fog.jpg');
    expect(imageFor(p, 'Other')).toBe(p.images[0]);
  });
});
