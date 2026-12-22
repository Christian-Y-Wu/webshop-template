import { siteConfig } from '@/config/site';
import type { ShippingZone } from '@/config/settings-schema';
import { COUNTRY_CODES } from '@/lib/countries';

/* ==========================================================================
   SHIPPING — which countries, at what price.

   No zones configured: the flat rate, to every country, free above the
   store's threshold. With zones, a country is matched to the zone that names
   it, then to the "everywhere else" zone (*), and otherwise can't be shipped
   to — the checkout simply doesn't offer it, and the server refuses it.
   ========================================================================== */

export type DeliveryMethod = 'ship' | 'pickup' | 'digital';

export interface ShippingQuote {
  available: boolean;
  price: number;
  /** Free above this subtotal in this zone; null = never. */
  freeOver: number | null;
  estimate?: string;
  zone?: string;
}

function zoneFor(country: string | undefined, zones: ShippingZone[]): ShippingZone | undefined {
  const code = (country ?? '').toUpperCase();
  return zones.find((z) => z.countries.includes(code)) ?? zones.find((z) => z.countries.includes('*'));
}

export function quoteShipping(
  subtotal: number,
  { country, method = 'ship' }: { country?: string; method?: DeliveryMethod } = {},
): ShippingQuote {
  const { shippingZones, shippingFlatRate } = siteConfig.checkout;
  const threshold = siteConfig.freeShippingThreshold;

  if (method !== 'ship') return { available: true, price: 0, freeOver: null };

  const quote = (rate: number, freeOver: number | null, extra: Partial<ShippingQuote> = {}): ShippingQuote => ({
    available: true,
    // An empty cart ships nothing.
    price: subtotal === 0 || (freeOver !== null && subtotal >= freeOver) ? 0 : rate,
    freeOver,
    ...extra,
  });

  if (shippingZones.length === 0) return quote(shippingFlatRate, threshold);

  // Before the buyer has picked a country, quote the first zone — the store's
  // home market, by convention — rather than nothing.
  const zone = country ? zoneFor(country, shippingZones) : shippingZones[0];
  if (!zone) return { available: false, price: 0, freeOver: null };
  return quote(zone.rate, zone.freeOver === undefined ? threshold : zone.freeOver, {
    zone: zone.name,
    estimate: zone.estimate || undefined,
  });
}

/** Every country the checkout may offer, as ISO codes. */
export function shippableCountries(): string[] {
  const zones = siteConfig.checkout.shippingZones;
  if (zones.length === 0 || zones.some((z) => z.countries.includes('*'))) return COUNTRY_CODES;
  const listed = new Set(zones.flatMap((z) => z.countries));
  return COUNTRY_CODES.filter((c) => listed.has(c));
}

/** The country to preselect: the first one the store named, if it named any. */
export function homeCountry(): string {
  const first = siteConfig.checkout.shippingZones.flatMap((z) => z.countries).find((c) => c !== '*');
  if (first) return first;
  // "da-DK" → DK. A store that sells in kroner is probably in Denmark.
  const locale = siteConfig.currencies.find((c) => c.code === siteConfig.defaultCurrency)?.locale;
  return locale?.split('-')[1] ?? '';
}

/** True while the price depends on a country the buyer hasn't picked yet. */
export const shippingDependsOnCountry = siteConfig.checkout.shippingZones.length > 1;

/**
 * Wallet buttons (Apple Pay, Google Pay, Link) skip the address form: Stripe's
 * own page collects the address. That only works when it can't change the price.
 */
export const walletsAvailable =
  siteConfig.checkout.walletButtons &&
  (siteConfig.checkout.provider === 'stripe' || siteConfig.checkout.provider === 'demo') &&
  !shippingDependsOnCountry;
