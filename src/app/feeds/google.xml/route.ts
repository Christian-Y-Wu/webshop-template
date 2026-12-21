import { siteConfig } from '@/config/site';
import { products } from '@/lib/data/products';
import { formatAmount } from '@/lib/money';
import { unitPrice } from '@/lib/pricing';
import { siteUrl } from '@/lib/site-url';

/* ==========================================================================
   /feeds/google.xml — the catalogue as a Google Merchant Center feed.

   Paste the URL into Merchant Center (Meta, Pinterest and TikTok read the same
   format) and it stays in step with the store on every deploy. Google requires
   a real photo for each item, so products still on placeholder art are left
   out rather than getting the whole feed rejected.
   ========================================================================== */

export const dynamic = 'force-static';

const esc = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function GET() {
  const currency = siteConfig.defaultCurrency;
  const price = (n: number) => `${formatAmount(n, currency)} ${currency}`;

  const items = products.flatMap((p) => {
    const photos = p.images.flatMap((i) => (i.src ? [new URL(i.src, siteUrl).href] : []));
    if (photos.length === 0) return [];

    // One entry per size, grouped, so shoppers searching for "size M" match.
    return (p.sizes?.length ? p.sizes : [undefined]).map((size) => {
      const now = unitPrice(p, size);
      const onSale = Boolean(p.compareAtPrice && p.compareAtPrice > now);
      const tags: [string, string | undefined][] = [
        ['g:id', size ? `${p.id}-${size}` : p.id],
        ['g:item_group_id', size ? p.id : undefined],
        ['g:size', size],
        ['g:title', size ? `${p.title} – ${size}` : p.title],
        ['g:description', p.description.slice(0, 5000)],
        ['g:link', `${siteUrl}/products/${p.slug}${size ? `?size=${encodeURIComponent(size)}` : ''}`],
        ['g:image_link', photos[0]],
        ...photos.slice(1, 11).map((src): [string, string] => ['g:additional_image_link', src]),
        ['g:availability', p.stock > 0 ? 'in_stock' : 'out_of_stock'],
        ['g:price', price(onSale ? p.compareAtPrice! : now)],
        ['g:sale_price', onSale ? price(now) : undefined],
        ['g:brand', p.brand ?? siteConfig.name],
        ['g:condition', 'new'],
        ['g:identifier_exists', 'no'],
      ];
      const rows = tags.filter(([, v]) => v).map(([k, v]) => `      <${k}>${esc(v!)}</${k}>`);
      return `    <item>\n${rows.join('\n')}\n    </item>`;
    });
  });

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${esc(siteConfig.name)}</title>
    <link>${esc(siteUrl)}</link>
    <description>${esc(siteConfig.description)}</description>
${items.join('\n')}
  </channel>
</rss>
`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
