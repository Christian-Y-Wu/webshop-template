import { describe, expect, it } from 'vitest';
import { importProducts, parseCsv, productsToCsv } from '@/lib/admin/products-csv';
import { validateProducts } from '@/lib/admin/validate-products';
import { collections } from '@/lib/data/collections';
import { products } from '@/lib/data/products';
import type { Product } from '@/lib/types';

const TODAY = '2027-01-01';
const errorsIn = (input: unknown) =>
  validateProducts(input, { collectionHandles: new Set(collections.map((c) => c.handle)) }).errors;
const read = (csv: string, existing: Product[] = []) => importProducts(csv, existing, TODAY);

describe('spreadsheet', () => {
  it('exports and imports without losing anything', () => {
    const some = products.slice(0, 6);
    const back = read(productsToCsv(some), some);
    expect(back.problems).toEqual([]);
    expect(back.added).toBe(0);
    expect(back.products).toEqual(some);
  });

  it('keeps a title from running as a formula in Excel', () => {
    const nasty = '=HYPERLINK("http://evil.example","x")';
    const csv = productsToCsv([{ ...products[0], title: nasty, tagline: '+1', subtitle: '@x' }]);
    expect(csv).toContain(`"'=HYPERLINK(`);
    expect(csv).not.toMatch(/(^|[,\n])"?[=+@]/);
    expect(read(csv, [products[0]]).products[0].title).toBe(nasty);
  });

  it('reads quotes, line breaks, semicolons and a BOM', () => {
    expect(parseCsv('\uFEFFa;b\r\n"x;1";"say ""hi""\nthere"\r\n')).toEqual([['a', 'b'], ['x;1', 'say "hi"\nthere']]);
  });

  it.each([
    ['1.299,50', 1299.5], ['1,299.50', 1299.5], ['32,5', 32.5], ['32.50', 32.5], ['1.299', 1299], ['0,125', 0.125], ['kr. 99', 99], ['99,-', 99], ['1 299,00', 1299], ['kr. 1.299,50', 1299.5], ['$20', 20],
  ])('reads the price %s', (text, price) => {
    expect(read(`slug;title;price\nmug;Mug;"${text}"`).products[0]?.price).toBe(price);
  });

  it('says which row is wrong and takes the rest', () => {
    const result = read('slug,title,price\nmug,Mug,20\n,,\nbad,,\nworse,Worse,abc');
    expect(result.products.map((p) => p.slug)).toEqual(['mug']);
    expect(result.problems.length).toBeGreaterThanOrEqual(2);
    expect(result.problems.join(' ')).toMatch(/Row/);
  });

  it('goes through the same check as everything else before it is saved', () => {
    const { products: imported } = read('slug,title,price,images\nmug,Mug,20,javascript:alert(1)\ncup,Cup,-5,');
    expect(errorsIn(imported).length).toBeGreaterThan(0);
    expect(errorsIn(read('slug,title,price\nmug,Mug,20').products)).toEqual([]);
  });

  it('clears a field when its cell is emptied', () => {
    const [was] = [{ ...products[0], tagline: 'Old' }];
    expect(read(`slug,tagline\n${was.slug},`, [was]).products[0].tagline).toBeUndefined();
  });
});

describe('validateProducts', () => {
  const base = products[0];
  it('accepts the demo catalogue', () => expect(errorsIn(products)).toEqual([]));

  it.each<[string, object]>([
    ['a javascript: photo', { images: [{ seed: 'a', alt: 'a', src: 'javascript:alert(1)' }] }],
    ['an http photo', { images: [{ seed: 'a', alt: 'a', src: 'http://x.y/a.jpg' }] }],
    ['a negative price', { price: -1 }],
    ['a price that is text', { price: '20' }],
    ['a price for a size that isn’t there', { sizePrices: { ZZ: 10 } }],
    ['six stars', { reviews: [{ author: 'A', rating: 6, title: '', body: 'x', date: TODAY, verified: true }] }],
    ['a slug with a slash', { slug: 'a/b' }],
  ])('refuses %s', (_name, change) => {
    expect(errorsIn([{ ...base, ...change }]).length).toBeGreaterThan(0);
  });
});
