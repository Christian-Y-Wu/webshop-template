import { siteConfig } from '@/config/site';
import { CURRENCY_HOME, REGION_REQUIRED, SHIPPING_COUNTRIES } from '@/config/countries';
import { LIMITS, cleanMultiline, cleanText, isValidEmail } from '@/lib/form-submission';

/* ==========================================================================
   CUSTOMER DETAILS — who the order is for and where it goes.

   One parser, used by the checkout form (to point at the field that needs
   fixing) and by /api/checkout (which trusts nothing the form says). Whatever
   comes out of here is what the payment provider and the order email receive.
   ========================================================================== */

export interface CustomerDetails {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  address2: string;
  city: string;
  region: string;
  postalCode: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  /** Delivery instructions or a gift message. */
  note: string;
}

export type CustomerField = keyof CustomerDetails;
export type CustomerErrors = Partial<Record<CustomerField, string>>;

/** Countries this store delivers to (Admin Studio → Payments & checkout). */
export function shippingCountries(): string[] {
  const { countries } = siteConfig.checkout;
  return countries.length ? countries : SHIPPING_COUNTRIES;
}

export function defaultCountry(): string {
  const allowed = shippingCountries();
  const home = CURRENCY_HOME[siteConfig.defaultCurrency];
  return home && allowed.includes(home) ? home : allowed[0];
}

export function emptyCustomer(): CustomerDetails {
  return {
    email: '', firstName: '', lastName: '', phone: '', address: '', address2: '',
    city: '', region: '', postalCode: '', country: defaultCountry(), note: '',
  };
}

/** Places with no postal codes, where asking for one blocks a real address. */
const NO_POSTAL_CODE = new Set(['AE', 'AG', 'AO', 'AW', 'BS', 'BZ', 'BJ', 'BO', 'BW', 'BF', 'BI', 'CM', 'CF', 'CG', 'CD', 'CI', 'DJ', 'DM', 'FJ', 'GM', 'GH', 'GD', 'GY', 'HK', 'IE', 'JM', 'KE', 'KI', 'MO', 'MW', 'ML', 'MR', 'NR', 'NU', 'PA', 'QA', 'RW', 'KN', 'LC', 'ST', 'SC', 'SL', 'SB', 'SR', 'TZ', 'TL', 'TK', 'TG', 'TO', 'TT', 'TV', 'UG', 'VU', 'YE', 'ZW']);

export function needsPostalCode(country: string): boolean {
  return !NO_POSTAL_CODE.has(country);
}

/**
 * Clean and check untrusted details. `address: false` is for orders with
 * nothing to ship, and for express checkout, where the wallet supplies it.
 */
export function parseCustomer(
  input: unknown,
  opts: { address: boolean; contact?: boolean } = { address: true },
): { customer: CustomerDetails; errors: CustomerErrors } {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>;
  const customer: CustomerDetails = {
    email: cleanText(raw.email, LIMITS.email),
    firstName: cleanText(raw.firstName, 60),
    lastName: cleanText(raw.lastName, 60),
    phone: cleanText(raw.phone, 30),
    address: cleanText(raw.address, 120),
    address2: cleanText(raw.address2, 120),
    city: cleanText(raw.city, 80),
    region: cleanText(raw.region, 80),
    postalCode: cleanText(raw.postalCode, 20),
    country: cleanText(raw.country, 2).toUpperCase(),
    note: cleanMultiline(raw.note, 500),
  };

  const errors: CustomerErrors = {};
  if (opts.contact !== false) {
    if (!isValidEmail(customer.email)) errors.email = 'Enter a valid email address.';
    if (!customer.firstName) errors.firstName = 'Enter your first name.';
    if (!customer.lastName) errors.lastName = 'Enter your last name.';
  }
  if (opts.address) {
    if (!customer.address) errors.address = 'Enter your street and number.';
    if (!customer.city) errors.city = 'Enter your town or city.';
    if (!shippingCountries().includes(customer.country)) errors.country = 'We don’t deliver there yet.';
    else {
      if (needsPostalCode(customer.country) && !customer.postalCode) errors.postalCode = 'Enter your postal code.';
      if (REGION_REQUIRED.has(customer.country) && !customer.region) errors.region = 'Enter your state or province.';
    }
  }
  return { customer, errors };
}

export function fullName(c: Pick<CustomerDetails, 'firstName' | 'lastName'>): string {
  return [c.firstName, c.lastName].filter(Boolean).join(' ');
}

/** The address as lines on a label. */
export function addressLines(c: CustomerDetails): string[] {
  return [
    fullName(c),
    c.address,
    c.address2,
    [c.postalCode, c.city, c.region].filter(Boolean).join(' '),
    c.country,
  ].filter(Boolean);
}
