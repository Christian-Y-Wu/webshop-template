import { describe, expect, it } from 'vitest';
import { lineId, reconcile, roomFor } from '@/lib/cart';
import { decodeCart, decodeWishlist, encodeCart, encodeWishlist } from '@/lib/cart-link';
import { getProduct } from '@/lib/data/products';
import type { CartLine } from '@/lib/types';

const sweater = getProduct('aria-merino-sweater')!;
const line = (over: Partial<CartLine> = {}): CartLine => ({
  id: lineId(sweater.id, 'Oat', 'M'),
  productId: sweater.id,
  slug: sweater.slug,
  title: sweater.title,
  price: sweater.price,
  image: sweater.images[0],
  color: 'Oat',
  size: 'M',
  quantity: 1,
  ...over,
} as CartLine);

describe('reconcile', () => {
  it('leaves an up-to-date cart alone', () => {
    const { lines, changed } = reconcile([line()]);
    expect(changed).toBe(false);
    expect(lines).toHaveLength(1);
  });

  it('charges today’s price, not the stored one', () => {
    const { lines, changed } = reconcile([line({ price: 1 })]);
    expect(changed).toBe(true);
    expect(lines[0].price).toBe(sweater.price);
  });

  it('drops products and sizes that are gone', () => {
    expect(reconcile([line({ productId: 'nope' })])).toEqual({ lines: [], changed: true });
    expect(reconcile([line({ size: 'XXXXL' })])).toEqual({ lines: [], changed: true });
    expect(reconcile([line({ size: undefined })])).toEqual({ lines: [], changed: true });
  });

  it('never holds more than there is, across lines of the same product', () => {
    const { lines } = reconcile([
      line({ quantity: 99_999 }),
      line({ id: lineId(sweater.id, 'Oat', 'L'), size: 'L', quantity: 5 }),
    ]);
    const total = lines.reduce((sum, l) => sum + l.quantity, 0);
    expect(total).toBeLessThanOrEqual(Math.min(sweater.stock, 99));
    expect(roomFor(lines, sweater.id)).toBe(Math.min(sweater.stock, 99) - total);
  });

  it.each([null, 'x', {}, 7, [null, 3, { id: 1 }, { ...line(), quantity: -2 }, { ...line(), quantity: 1.5 }]])(
    'survives whatever is in the browser (%#)',
    (stored) => expect(reconcile(stored).lines).toEqual([]),
  );
});

describe('cart links', () => {
  it('goes out and comes back', () => {
    const [item] = decodeCart(encodeCart([line({ quantity: 2 })]));
    expect(item).toMatchObject({ color: 'Oat', size: 'M', quantity: 2 });
    expect(item.product.id).toBe(sweater.id);
  });

  it('ignores what it doesn’t know, and never guesses a size', () => {
    expect(decodeCart('nope~~~3')).toEqual([]);
    expect(decodeCart('aria-merino-sweater~Oat')).toEqual([]);
    expect(decodeCart('aria-merino-sweater~Oat~M~-4')[0].quantity).toBe(1);
    expect(decodeCart('aria-merino-sweater~Oat~M~100000')[0].quantity).toBeLessThanOrEqual(99);
    expect(decodeCart('%E0%A4%A~%~%')).toEqual([]);
    expect(decodeCart('x,'.repeat(5000))).toEqual([]);
  });

  it('shares a wishlist once per product', () => {
    const link = encodeWishlist([sweater.id, sweater.id, 'nope']);
    expect(decodeWishlist(link).map((p) => p.id)).toEqual([sweater.id]);
  });
});
