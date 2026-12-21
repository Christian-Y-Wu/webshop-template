/* Countries a parcel can be addressed to, as ISO 3166-1 alpha-2 codes. This is
   the set Stripe Checkout accepts for shipping addresses, so a country offered
   here is never refused by the provider. Names come from the browser
   (Intl.DisplayNames), which already speaks the visitor's language. */
export const SHIPPING_COUNTRIES: string[] = (
  'AC AD AE AF AG AI AL AM AO AQ AR AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ ' +
  'CA CD CF CG CH CI CK CL CM CN CO CR CV CW CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FO FR ' +
  'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MK ML MM MN MO MQ MR MS MT MU MV MW MX MY MZ ' +
  'NA NC NE NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PY QA RE RO RS RU RW ' +
  'SA SB SC SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SZ TA TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ ' +
  'UA UG US UY UZ VA VC VE VG VN VU WF WS XK YE YT ZA ZM ZW'
).split(' ');

/** Countries whose postal systems (and PayPal) insist on a state or province. */
export const REGION_REQUIRED = new Set(['US', 'CA', 'AU']);

/** Best first guess for the country field, from the store's currency. */
export const CURRENCY_HOME: Record<string, string> = {
  USD: 'US', EUR: 'DE', GBP: 'GB', DKK: 'DK', SEK: 'SE', NOK: 'NO', CHF: 'CH', CAD: 'CA', AUD: 'AU', JPY: 'JP',
};
