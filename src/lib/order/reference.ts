import { randomInt } from 'node:crypto';

/** No 0/O, 1/I/L, or vowels that spell something: these get read out loud. */
const ALPHABET = '23456789BCDFGHJKMNPQRSTVWXYZ';

/** "261221-K7QX2M": sortable by date, unguessable after the dash. */
export function orderReference(now: Date = new Date()): string {
  const stamp = now.toISOString().slice(2, 10).replace(/-/g, '');
  let noise = '';
  for (let i = 0; i < 6; i++) noise += ALPHABET[randomInt(ALPHABET.length)];
  return `${stamp}-${noise}`;
}

export function isOrderReference(value: unknown): value is string {
  return typeof value === 'string' && /^\d{6}-[2-9B-DF-HJKMNP-TV-Z]{6}$/.test(value);
}
