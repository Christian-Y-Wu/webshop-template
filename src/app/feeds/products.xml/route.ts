import { siteConfig } from '@/config/site';
import { moneyString } from '@/lib/money';
import { collectionMap } from '@/lib/data/collections';
import { priceFor, products } from '@/lib/data/products';
import { productImages } from '@/lib/seo';
import { quoteShipping } from '@/lib/shipping';
import { siteUrl } from '@/lib/site-url';
import type { Product } from '@/lib/types';
import { xml } from '@/lib/xml';

/* ==========================================================================
   /feeds/products.xml — your catalogue as Google Merchant Center reads it
   (Meta, Pinterest and TikTok take the same file).

   Paste the address into Merchant Center → Products → Add from a file/URL and
   it is fetched daily. Built with the site, so it always matches the pages:
   a price that differs between feed and page gets products rejected.

   Only products with a real photo are listed — Google refuses the others.
   ========================================================================== */

export const dynamic = 'force-static';

const tag = (name: string, value: string | number | undefined) =>
  value === undefined || value === '' ? '' : `      <g:${name}>${xml(value)}</g:${name}>\n`;

function item(product: Product, size?: string): string {
  const { defaultCurrency, checkout, name } = siteConfig;
  const money = (amount: number) => `${moneyString(amount, defaultCurrency)} ${defaultCurrency}`;
  const [image, ...more] = productImages(product);
  const price = priceFor(product, size);
  const onSale = price === product.price && product.compareAtPrice != null && product.compareAtPrice > price;
  const collection = collectionMap.get(product.collections.find((c) => c !== 'all') ?? '');

  // One shipping line per listed country; "everywhere else" can't be written.
  const shipping = product.digital
    ? ''
    : checkout.shippingZones
        .flatMap((z) => z.countries)
        .filter((c) => c !== '*')
        .map((country) => {
          const quote = quoteShipping(price, { country });
          return `      <g:shipping><g:country>${xml(country)}</g:country><g:price>${xml(money(quote.price))}</g:price></g:shipping>\n`;
        })
        .join('');

  return (
    '    <item>\n' +
    tag('id', size ? `${product.id}-${size}` : product.id) +
    (size ? tag('item_group_id', product.id) : '') +
    tag('title', [product.title, size].filter(Boolean).join(' – ').slice(0, 150)) +
    tag('description', product.description.slice(0, 5000)) +
    tag('link', `${siteUrl}/products/${product.slug}`) +
    tag('image_link', image) +
    more.slice(0, 10).map((src) => tag('additional_image_link', src)).join('') +
    tag('availability', product.stock > 0 ? 'in_stock' : 'out_of_stock') +
    tag('price', money(onSale ? product.compareAtPrice! : price)) +
    (onSale ? tag('sale_price', money(price)) : '') +
    tag('condition', 'new') +
    tag('brand', product.brand ?? name) +
    // No barcode in the catalogue. Saying so is allowed; leaving it out isn't.
    tag('identifier_exists', 'no') +
    tag('size', size) +
    tag('product_type', collection?.title) +
    shipping +
    '    </item>\n'
  );
}

export function GET() {
  const listed = products.filter((p) => productImages(p).length > 0);
  // A size only becomes its own entry when it has its own price.
  const items = listed.flatMap((p) => (p.sizePrices && p.sizes?.length ? p.sizes.map((s) => item(p, s)) : [item(p)]));

  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n  <channel>\n' +
      `    <title>${xml(siteConfig.name)}</title>\n    <link>${xml(siteUrl)}</link>\n` +
      `    <description>${xml(siteConfig.description)}</description>\n` +
      items.join('') +
      '  </channel>\n</rss>\n',
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
}
