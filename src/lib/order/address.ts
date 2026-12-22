import { isCountryCode } from '@/lib/countries';
import { LIMITS, cleanMultiline, cleanText, isValidEmail } from '@/lib/form-submission';
import { shippableCountries, type DeliveryMethod } from '@/lib/shipping';

/* ==========================================================================
   CUSTOMER DETAILS — what the store needs to actually send a parcel.

   Used by the checkout form (to say what's missing before the request) and by
   the API route (which decides). Lenient about formats — postcodes and phone
   numbers differ in every country — strict about what is missing.
   ========================================================================== */

export interface Address {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  postalCode: string;
  /** State, province or region; only some countries use one. */
  region?: string;
  country: string;
  phone?: string;
}

export interface CustomerDetails {
  email: string;
  name: string;
  phone?: string;
  /** Absent for pickup and digital orders. */
  address?: Address;
  note?: string;
}

export type CustomerField =
  | 'email' | 'name' | 'line1' | 'city' | 'postalCode' | 'region' | 'country';

/** Where a parcel (and PayPal) needs a state or province. */
export const REGION_REQUIRED = new Set(['US', 'CA', 'AU']);

/** Countries that don't use postcodes, or not everywhere. */
const NO_POSTCODE = new Set(['AE', 'AG', 'AO', 'AW', 'BS', 'BZ', 'BO', 'BW', 'BF', 'BI', 'CM', 'CF', 'KM', 'CG', 'CD', 'CI', 'CW', 'DJ', 'DM', 'GQ', 'ER', 'FJ', 'GA', 'GM', 'GH', 'GD', 'GY', 'HK', 'IE', 'JM', 'KI', 'MO', 'MW', 'ML', 'MR', 'NR', 'QA', 'RW', 'KN', 'LC', 'ST', 'SC', 'SL', 'SB', 'SR', 'SY', 'TL', 'TG', 'TO', 'TT', 'TV', 'UG', 'VU', 'YE', 'ZW']);

export function parseCustomer(
  input: unknown,
  method: DeliveryMethod,
): { customer: CustomerDetails; missing: CustomerField[] } {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const missing: CustomerField[] = [];

  const email = cleanText(raw.email, LIMITS.email);
  if (!isValidEmail(email)) missing.push('email');

  const name = cleanText(raw.name, LIMITS.name);
  if (!name) missing.push('name');

  const phone = cleanText(raw.phone, 40).replace(/[^\d+()\-\s./]/g, '') || undefined;
  const note = cleanMultiline(raw.note, 500) || undefined;

  if (method !== 'ship') return { customer: { email, name, phone, note }, missing };

  const line1 = cleanText(raw.line1, 160);
  const city = cleanText(raw.city, 100);
  const postalCode = cleanText(raw.postalCode, 20);
  const country = cleanText(raw.country, 2).toUpperCase();
  const region = cleanText(raw.region, 100) || undefined;

  if (!line1) missing.push('line1');
  if (!city) missing.push('city');
  if (!isCountryCode(country) || !shippableCountries().includes(country)) missing.push('country');
  if (!postalCode && !NO_POSTCODE.has(country)) missing.push('postalCode');
  if (!region && REGION_REQUIRED.has(country)) missing.push('region');

  return {
    customer: {
      email,
      name,
      phone,
      note,
      address: {
        name,
        line1,
        line2: cleanText(raw.line2, 160) || undefined,
        city,
        postalCode,
        region,
        country,
        phone,
      },
    },
    missing,
  };
}

/** One line per row, the way it goes on a label. */
export function addressLines(a: Address, countryLabel: string = a.country): string[] {
  return [
    a.name,
    a.line1,
    a.line2,
    [a.postalCode, a.city].filter(Boolean).join(' '),
    a.region,
    countryLabel,
  ].filter((l): l is string => Boolean(l));
}
