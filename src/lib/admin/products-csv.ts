import type { Product } from '@/lib/types';
import { slugify } from '@/lib/utils';

/* ==========================================================================
   PRODUCTS ⇄ SPREADSHEET

   Export, edit forty prices in Excel or Sheets, import again. A row is matched
   on its slug: known slugs are updated, new ones added, and nothing is ever
   deleted by an import. Columns that aren't in the file are left alone, so a
   sheet with only `slug` and `stock` is a stock update.

   Lists use a bar:   sizes   XS|S|M
                      colors  Oat:#e5dcc5|Ink:#1a1816
                      images  https://…/front.jpg|https://…/back.jpg
   ========================================================================== */

export const CSV_COLUMNS = [
  'slug', 'title', 'subtitle', 'tagline', 'description', 'price', 'compareAtPrice', 'lowestPrice30d', 'stock',
  'sizes', 'sizePrices', 'colors', 'collections', 'tags', 'images', 'materials', 'care', 'digital',
] as const;
type Column = (typeof CSV_COLUMNS)[number];

/* ---- Writing -------------------------------------------------------------- */

/**
 * A cell that starts with = + - @ is a formula to a spreadsheet. A product
 * called `=HYPERLINK(…)` would run on the computer of whoever opens the file,
 * so such a cell gets an apostrophe in front — and loses it again on import.
 */
function cell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",;\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function productsToCsv(products: Product[]): string {
  const read: Record<Column, (p: Product) => unknown> = {
    slug: (p) => p.slug,
    title: (p) => p.title,
    subtitle: (p) => p.subtitle,
    tagline: (p) => p.tagline,
    description: (p) => p.description,
    price: (p) => p.price,
    compareAtPrice: (p) => p.compareAtPrice,
    lowestPrice30d: (p) => p.lowestPrice30d,
    stock: (p) => p.stock,
    sizes: (p) => p.sizes?.join('|'),
    sizePrices: (p) => Object.entries(p.sizePrices ?? {}).map(([size, price]) => `${size}:${price}`).join('|'),
    colors: (p) => p.colors?.map((c) => `${c.name}:${c.hex}`).join('|'),
    collections: (p) => p.collections.join('|'),
    tags: (p) => p.tags?.join('|'),
    images: (p) => p.images.flatMap((i) => (i.src ? [i.src] : [])).join('|'),
    materials: (p) => p.materials,
    care: (p) => p.care,
    digital: (p) => (p.digital ? 'yes' : ''),
  };
  const rows = products.map((p) => CSV_COLUMNS.map((c) => cell(read[c](p))).join(','));
  // The mark in front tells Excel the file is UTF-8, or "Ærø" becomes "Ã†rÃ¸".
  return `\uFEFF${[CSV_COLUMNS.join(','), ...rows].join('\r\n')}\r\n`;
}

/* ---- Reading -------------------------------------------------------------- */

/** RFC 4180, plus the semicolons a European Excel writes. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const head = text.slice(0, text.search(/[\r\n]|$/));
  const count = (c: string) => head.split(c).length;
  const separator = count(';') > count(',') ? ';' : count('\t') > count(',') ? '\t' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (c === '"' && field === '') quoted = true;
    else if (c === separator) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      rows.push([...row, field]);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows
    .map((r) => r.map((v) => v.trim().replace(/^'(?=[=+\-@])/, '')))
    .filter((r) => r.some(Boolean));
}

const list = (value: string) => value.split('|').map((v) => v.trim()).filter(Boolean);

/** "1.299,50", "1,299.50", "$49", "kr. 49" and "49,-" are all prices. */
function number(value: string): number {
  // The point in "kr." and the comma in "49,-" are not decimals: start at the
  // first digit (or its minus) and stop at the last one.
  const digits = value.match(/-?\d[\d.,\s'’]*/)?.[0].replace(/[^\d.,-]/g, '').replace(/[.,]+$/, '');
  if (!digits) return Number.NaN;
  const decimal = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
  // Three digits after a separator is a thousand, not a fraction — unless it's 0.125.
  const isDecimal = decimal >= 0 && (digits.length - decimal - 1 !== 3 || /^0[.,]/.test(digits));
  const whole = (isDecimal ? digits.slice(0, decimal) : digits).replace(/[.,]/g, '');
  return Number(isDecimal ? `${whole}.${digits.slice(decimal + 1)}` : whole);
}

/** Apply a row. An empty cell clears a field, but doesn't add an empty one. */
function merge(product: Product, change: Partial<Product>): Product {
  const next = { ...product, ...change };
  for (const key of Object.keys(change) as (keyof Product)[]) {
    const value = change[key];
    const empty = value === null || (Array.isArray(value) && value.length === 0);
    if (value === undefined || (empty && !(key in product))) delete next[key];
  }
  return next;
}

export interface CsvImport {
  products: Product[];
  added: number;
  updated: number;
  problems: string[];
}

export function importProducts(csv: string, existing: Product[], today: string): CsvImport {
  const [header = [], ...rows] = parseCsv(csv);
  const columns = header.map((h) => CSV_COLUMNS.find((c) => c.toLowerCase() === h.toLowerCase().replace(/[\s_-]/g, '')));
  const problems: string[] = [];
  if (!columns.includes('slug') && !columns.includes('title')) {
    return { products: existing, added: 0, updated: 0, problems: ['The first row must name the columns, with at least "slug" or "title".'] };
  }

  const products = existing.map((p) => ({ ...p }));
  let added = 0;
  let updated = 0;

  rows.forEach((row, r) => {
    const values = new Map<Column, string>();
    columns.forEach((c, i) => c && values.set(c, row[i] ?? ''));
    const title = values.get('title') ?? '';
    const slug = values.get('slug') || slugify(title);
    const where = `Row ${r + 2}${title || slug ? ` (${title || slug})` : ''}`;
    if (!slug) return void problems.push(`${where}: needs a title or a slug.`);

    const change: Partial<Product> = {};
    const amount = (column: Column): number | null | undefined => {
      const raw = values.get(column);
      if (raw === undefined) return undefined;
      if (raw === '') return null;
      const n = number(raw);
      if (Number.isFinite(n) && n >= 0) return n;
      problems.push(`${where}: "${raw}" is not a number (${column}).`);
      return undefined;
    };

    for (const key of ['title', 'subtitle', 'tagline', 'description', 'materials', 'care'] as const) {
      const text = values.get(key);
      if (text !== undefined && (text || (key !== 'title' && key !== 'description'))) change[key] = text || undefined;
    }
    const price = amount('price');
    if (typeof price === 'number') change.price = price;
    const compareAt = amount('compareAtPrice');
    if (compareAt !== undefined) change.compareAtPrice = compareAt;
    const lowest = amount('lowestPrice30d');
    if (lowest !== undefined) change.lowestPrice30d = lowest;
    const stock = amount('stock');
    if (typeof stock === 'number') change.stock = Math.round(stock);

    if (values.has('sizes')) change.sizes = list(values.get('sizes')!);
    if (values.has('sizePrices')) {
      const pairs = list(values.get('sizePrices')!).map((p) => [p.slice(0, p.lastIndexOf(':')), number(p.slice(p.lastIndexOf(':') + 1))] as const);
      if (pairs.some(([size, p]) => !size || !Number.isFinite(p))) problems.push(`${where}: write size prices as "S:20|L:25".`);
      else change.sizePrices = pairs.length ? Object.fromEntries(pairs) : undefined;
    }
    if (values.has('colors')) {
      change.colors = list(values.get('colors')!).map((c) => {
        const [name, hex] = c.split(':').map((v) => v.trim());
        // The sheet has no column for a colour's photo: keep the one it had.
        const image = products.find((p) => p.slug === slug)?.colors?.find((k) => k.name === name)?.image;
        return { name, hex: /^#[0-9a-f]{6}$/i.test(hex ?? '') ? hex : '#cccccc', ...(image ? { image } : {}) };
      });
    }
    if (values.get('collections')) change.collections = list(values.get('collections')!);
    if (values.has('tags')) change.tags = list(values.get('tags')!);
    if (values.has('digital')) change.digital = /^(yes|true|1|ja|oui|sí|si)$/i.test(values.get('digital')!) || undefined;

    const index = products.findIndex((p) => p.slug === slug);
    const before = products[index];
    if (values.get('images')) {
      change.images = list(values.get('images')!).map((src, i) => ({
        seed: before?.images[i]?.seed ?? `${slug}-${i + 1}`,
        alt: before?.images[i]?.alt || change.title || before?.title || slug,
        src,
      }));
    }

    if (before) {
      products[index] = merge(before, change);
      updated++;
      return;
    }
    if (!title || typeof price !== 'number') return void problems.push(`${where}: a new product needs a title and a price.`);
    products.push(merge({
      id: `p-${slug}`,
      slug,
      title,
      description: title,
      price,
      stock: 0,
      images: [{ seed: `${slug}-1`, alt: title }],
      collections: ['all'],
      rating: { rating: 0, count: 0 },
      createdAt: today,
    }, change));
    added++;
  });

  return { products, added, updated, problems };
}
