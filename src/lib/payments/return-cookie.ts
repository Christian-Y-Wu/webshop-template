/* ==========================================================================
   Which payment is this browser waiting for?

   Set when checkout sends the buyer away, read by the thank-you page. HttpOnly
   (no script needs it), Lax (the return is a link from the provider's site)
   and gone after a day.
   ========================================================================== */

export const PAYMENT_COOKIE =
  process.env.NODE_ENV === 'production' ? '__Host-aura_payment' : 'aura_payment';

export function paymentCookie(provider: string, id: string) {
  return {
    name: PAYMENT_COOKIE,
    value: `${provider}:${id}`,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 24 * 60 * 60,
  };
}

export function readPaymentCookie(value: string | undefined): { provider: string; id: string } | null {
  const match = /^([a-z]{3,12}):([A-Za-z0-9_]{6,80})$/.exec(value ?? '');
  return match ? { provider: match[1], id: match[2] } : null;
}
