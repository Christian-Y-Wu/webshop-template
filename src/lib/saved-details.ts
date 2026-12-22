/* ==========================================================================
   SAVED DELIVERY DETAILS — one address, on this device only.

   Written when a buyer ticks "remember my details" at checkout, or fills them
   in under Account → Address. Never sent anywhere until an order is placed.
   ========================================================================== */

export const EMPTY_DETAILS = {
  email: '', name: '', phone: '', line1: '', line2: '', city: '', postalCode: '', region: '', country: '', note: '',
};
export type Details = typeof EMPTY_DETAILS;

const KEY = 'aura:details';

/** Only the fields we know, and only text: storage can hold anything. */
export function parseDetails(raw: string | null): Partial<Details> {
  try {
    const value = JSON.parse(raw ?? '{}') as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(EMPTY_DETAILS).flatMap((k) => (typeof value?.[k] === 'string' ? [[k, value[k]]] : [])),
    );
  } catch {
    return {};
  }
}

export function readSavedDetails(): Partial<Details> {
  try {
    return parseDetails(window.localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

export function saveDetails(details: Details): void {
  try {
    // A note belongs to one order.
    window.localStorage.setItem(KEY, JSON.stringify({ ...details, note: '' }));
  } catch {
    // Private mode: nothing is remembered.
  }
}

export function forgetDetails(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to forget.
  }
}
