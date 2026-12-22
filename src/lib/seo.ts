import type { Metadata } from 'next';
import { siteConfig } from '@/config/site';
import { siteUrl } from '@/lib/site-url';
import { startingPrice, priceFor } from '@/lib/data/products';
import { hasSampleReviews } from '@/lib/data/reviews';
import { isHttpsUrl } from '@/lib/security/urls';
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
      locale: siteConfig.currencies.find((c) => c.code === siteConfig.defaultCurrency)?.locale?.replace('-', '_') ?? 'en_US',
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
    // Real profiles only: a bare https://instagram.com is the placeholder.
    sameAs: Object.values(siteConfig.social).filter((url) => isHttpsUrl(url) && new URL(url).pathname.length > 1),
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

/** Absolute addresses of a product's real photos. Placeholders have none. */
export function productImages(product: Product): string[] {
  return product.images.flatMap((image) => (image.src ? [new URL(image.src, BASE).href] : []));
}

export function productJsonLd(product: Product) {
  const url = `${BASE}/products/${product.slug}`;
  const images = productImages(product);
  const { varies } = startingPrice(product);
  const common = {
    priceCurrency: siteConfig.defaultCurrency,
    availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    itemCondition: 'https://schema.org/NewCondition',
    url,
  };

  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.title,
    description: product.description,
    sku: product.id,
    ...(images.length > 0 ? { image: images } : {}),
    brand: { '@type': 'Brand', name: product.brand ?? siteConfig.name },
    // Only ratings somebody gave. Google drops the page's rich result — and may
    // penalise the site — over stars that aren't there, and so should you.
    ...(siteConfig.features.reviews && product.rating.count > 0 && !hasSampleReviews(product.id)
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: product.rating.rating,
            reviewCount: product.rating.count,
          },
        }
      : {}),
    offers: varies
      ? product.sizes!.map((size) => ({ '@type': 'Offer', name: size, price: priceFor(product, size), ...common }))
      : { '@type': 'Offer', price: product.price, ...common },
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
