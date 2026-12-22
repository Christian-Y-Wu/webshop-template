import type { PaymentProvider } from '@/config/settings-schema';

export type { Order } from '@/lib/order/types';

export type CheckoutOutcome =
  /** Send the buyer here to pay. `id` is the provider's own payment id. */
  | { kind: 'redirect'; url: string; id?: string }
  /** Order accepted, payment happens out of band (invoice / bank transfer). */
  | { kind: 'placed'; reference: string; instructions: string; delivered: boolean }
  /** Nothing to redirect to: demo mode, or the provider isn't configured yet. */
  | { kind: 'unavailable'; reason: 'demo' | 'not_configured'; provider: PaymentProvider; missing: string[] }
  /** The provider was reached and said no. */
  | { kind: 'error'; message: string };

/** What a provider says about a payment when we ask it. */
export type PaymentState = 'paid' | 'pending' | 'open' | 'failed' | 'unknown';

export interface PaymentCheck {
  state: PaymentState;
  id?: string;
  reference?: string;
  total?: number;
  currency?: string;
  email?: string;
}

export function env(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
}

/** A provider that hangs must not hold the buyer's request open for minutes. */
export const PROVIDER_TIMEOUT_MS = 12_000;
