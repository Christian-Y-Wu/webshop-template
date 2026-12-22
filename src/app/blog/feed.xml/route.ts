import { siteConfig } from '@/config/site';
import { blogPosts } from '@/lib/data/blog';
import { siteUrl } from '@/lib/site-url';
import { xml } from '@/lib/xml';

/** /blog/feed.xml — the journal as RSS, for readers and newsletter tools. */

export const dynamic = 'force-static';

export function GET() {
  const posts = [...blogPosts].sort((a, b) => b.date.localeCompare(a.date));
  const items = posts.map(
    (p) =>
      '    <item>\n' +
      `      <title>${xml(p.title)}</title>\n` +
      `      <link>${xml(`${siteUrl}/blog/${p.slug}`)}</link>\n` +
      `      <guid isPermaLink="true">${xml(`${siteUrl}/blog/${p.slug}`)}</guid>\n` +
      `      <pubDate>${new Date(`${p.date}T08:00:00Z`).toUTCString()}</pubDate>\n` +
      `      <category>${xml(p.category)}</category>\n` +
      `      <description>${xml(p.excerpt)}</description>\n` +
      '    </item>\n',
  );
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n  <channel>\n' +
      `    <title>${xml(siteConfig.name)}</title>\n    <link>${xml(`${siteUrl}/blog`)}</link>\n` +
      `    <description>${xml(siteConfig.tagline)}</description>\n    <language>${xml(siteConfig.locale)}</language>\n` +
      `    <atom:link href="${xml(`${siteUrl}/blog/feed.xml`)}" rel="self" type="application/rss+xml"/>\n` +
      items.join('') +
      '  </channel>\n</rss>\n',
    { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } },
  );
}
