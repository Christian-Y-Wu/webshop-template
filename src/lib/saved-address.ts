import type { CustomerDetails } from '@/lib/customer';

/* The delivery details a shopper chose to keep on this device. Never sent
   anywhere on their own; checkout just starts filled in. */

const KEY = 'aura:address';
export type SavedAddress = Omit<CustomerDetails, 'note'>;

export function readAddress(): SavedAddress | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as SavedAddress) : null;
  } catch {
    return null;
  }
}

export function saveAddress({ note: _note, ...address }: CustomerDetails) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(address));
  } catch {
    /* Storage unavailable: they'll type it again next time. */
  }
}

export function forgetAddress() {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* Nothing saved, nothing to forget. */
  }
}
