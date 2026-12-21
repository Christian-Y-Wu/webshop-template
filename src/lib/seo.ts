import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';
import { siteUrl } from '@/lib/site-url';
import { hasPriceRange, unitPrice } from '@/lib/pricing';
import { showRating } from '@/lib/social-proof';
import type { Product } from '@/lib/types';

const BASE = siteUrl;

/** Build page metadata with sensible OG/Twitter defaults. */
export function buildMetadata({
  title,
  description,
  path = '/',
  images,
  noIndex,
}: {
  title?: string;
  description?: string;
  path?: string;
  images?: string[];
  noIndex?: boolean;
}): Metadata {
  const fullTitle = title ? `${title} · ${siteConfig.name}` : `${siteConfig.name} — ${siteConfig.tagline}`;
  const desc = description ?? siteConfig.description;
  const url = `${BASE}${path}`;
  const ogImages = images ?? [`${BASE}/opengraph-image`];

  return {
    title: fullTitle,
    description: desc,
    alternates: { canonical: url },
    robots: noIndex ? { index: false, follow: false } : undefined,
    openGraph: {
      type: 'website',
      title: fullTitle,
      description: desc,
      url,
      siteName: siteConfig.name,
      images: ogImages,
      locale: 'en_US',
    },
    twitter: {
      card: 'summary_large_image',
      title: fullTitle,
      description: desc,
      images: ogImages,
    },
  };
}

/* ---- JSON-LD builders ---------------------------------------------------- */

export function organizationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: siteConfig.legalName,
    alternateName: siteConfig.name,
    url: BASE,
    email: siteConfig.email,
    telephone: siteConfig.phone,
    sameAs: Object.values(siteConfig.social),
  };
}

export function websiteJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: siteConfig.name,
    url: BASE,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${BASE}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

export function productJsonLd(product: Product) {
  const photos = product.images.flatMap((i) => (i.src ? [new URL(i.src, BASE).href] : []));
  const url = `${BASE}/products/${product.slug}`;
  const shared = {
    priceCurrency: siteConfig.defaultCurrency,
    availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    url,
  };
  const prices = (product.sizes ?? []).map((s) => unitPrice(product, s));
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: product.description,
    sku: product.id,
    brand: { '@type': 'Brand', name: product.brand ?? siteConfig.name },
    ...(photos.length ? { image: photos } : {}),
    // Google penalises stars that aren't visible on the page.
    ...(showRating(product)
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: product.rating.rating,
            reviewCount: product.rating.count,
          },
        }
      : {}),
    offers: hasPriceRange(product)
      ? {
          '@type': 'AggregateOffer',
          lowPrice: Math.min(...prices),
          highPrice: Math.max(...prices),
          offerCount: prices.length,
          ...shared,
        }
      : { '@type': 'Offer', price: product.price, ...shared },
  };
}

export function breadcrumbJsonLd(items: { name: string; href: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: `${BASE}${item.href}`,
    })),
  };
}

export function faqJsonLd(faqs: { question: string; answer: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  };
}
