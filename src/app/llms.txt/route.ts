import { siteConfig } from '@/config/site';
import { collections } from '@/lib/data/collections';
import { contentPages } from '@/lib/data/pages';
import { products, startingPrice } from '@/lib/data/products';
import { siteUrl } from '@/lib/site-url';
import { baseCurrency, formatMoney } from '@/lib/utils';

/* ==========================================================================
   /llms.txt — the store in one plain page, for assistants that shop on a
   person's behalf. Nothing here isn't on the site already; it is the same
   catalogue and the same policies without the markup. (llmstxt.org)
   ========================================================================== */

export const dynamic = 'force-static';

const line = (text: string) => text.replace(/\s+/g, ' ').trim();

export function GET() {
  const product = (p: (typeof products)[number]) => {
    const { price, varies } = startingPrice(p);
    const cost = `${varies ? 'from ' : ''}${formatMoney(price, baseCurrency)}`;
    const about = line(p.tagline ?? p.subtitle ?? p.description).slice(0, 160);
    return `- [${line(p.title)}](${siteUrl}/products/${p.slug}): ${cost}, ${p.stock > 0 ? 'in stock' : 'sold out'}. ${about}`;
  };

  const text = [
    `# ${line(siteConfig.name)}`,
    `> ${line(siteConfig.description)}`,
    `Prices are in ${siteConfig.defaultCurrency}. Orders are placed by the buyer at ${siteUrl}/checkout. Questions: ${siteConfig.email}`,
    `A link can fill a cart for someone to look at: ${siteUrl}/cart?items=SLUG~COLOUR~SIZE~QUANTITY, with a comma between products. Leave out what a product doesn't have.`,
    '## Products',
    products.slice(0, 200).map(product).join('\n'),
    '## Collections',
    collections.map((c) => `- [${line(c.title)}](${siteUrl}/collections/${c.handle}): ${line(c.description)}`).join('\n'),
    '## Policies',
    contentPages.map((p) => `- [${line(p.title)}](${siteUrl}/pages/${p.slug}): ${line(p.intro)}`).join('\n'),
  ].join('\n\n');

  return new Response(`${text}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
