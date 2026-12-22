# Security

How AURA is secured, what the template does and doesn't protect, and the
hardening checklist before you take real customers' money.

## The security model in one paragraph

The deployed storefront is **immutable and (almost) stateless**: products and
configuration are compiled in at build time, there is no database, and no
runtime admin surface that can change the live site. What runs on the server
is a short list of API routes — checkout, payment webhooks, the forms, the
assistant and the studio (which refuses writes outside local development).
What doesn't exist can't be hacked — that is the template's main defence.

## Admin Studio (`/admin`)

| Property | How |
| --- | --- |
| **Off by default** | The studio only exists when `ADMIN_PASSWORD` is set. A fresh deploy exposes nothing. In production a password under 12 characters keeps it off too. |
| **Login protection** | 5 wrong passwords per visitor and 60 from everybody together, per 15 minutes. One IPv6 customer (/48) counts as one visitor. A browser that has signed in before has 5 tries of its own, so strangers can't lock you out by failing on purpose; its mark (`aura_known`, 180 days, `HttpOnly`) opens nothing by itself, and changing the password cancels it. Constant-time password comparison — no brute-forcing, no timing side channel. |
| **Sessions** | Signed HMAC-SHA256 tokens in an `HttpOnly`, `SameSite=Strict` cookie (`Secure` in production), 8-hour expiry. Signing out also ends a copied cookie, on that server instance. Changing the password invalidates all sessions; so does changing the optional `ADMIN_SESSION_SECRET`, which you should set if the password could be guessed from a leaked token. |
| **Route protection** | `src/proxy.ts` verifies the signature on every `/admin` request; every API route verifies it again itself. |
| **Injected scripts** | Every studio page has its own nonce in the Content-Security-Policy: a `<script>` that got into the page doesn't run. |
| **CSRF** | Mutating admin APIs additionally require a same-origin `Origin` header. |
| **Writes are dev-only** | Saving settings/products writes source files, which only works (and only makes sense) under `npm run dev` on your machine. A production deployment is **read-only by design** — even a stolen admin session cannot change the live store. |
| **Saved data is checked** | Links must be a path on the store, `https:`, `mailto:` or `tel:`; photos `https:` or a file in `/public`; text has length limits. A spreadsheet import goes through the same check, and an export can't run as a formula in Excel. |
| **Not indexed** | `robots.txt`, `X-Robots-Tag` and page metadata all exclude `/admin`. |

**Intended workflow:** edit locally in the studio → the studio writes
`store-settings.json` / `custom-products.json` → commit → deploy. The live
site never mutates.

## Customer accounts

The account area is a **clearly-labeled demo**: accounts live in the
visitor's own `localStorage`, and passwords are never stored or transmitted
(the password field is cosmetic). This is intentional — shipping a
half-secure homegrown auth backend in a template would be worse than
shipping none. Before launch, swap `src/components/providers/auth-provider.tsx`
for a real provider (Auth.js/NextAuth, Clerk, Supabase Auth, or your commerce
platform's customer accounts). The rest of the account UI only consumes
`user / login / register / logout`, so the swap is contained to that file.

## Checkout

- Charges happen on the **provider's** hosted pages (Stripe, PayPal, Mollie or
  a payment link you configure); card data never touches this codebase.
- Provider credentials are read from server env only and never serialised to
  the client. The Admin Studio is told *which* variables are missing, never
  their values.
- **No price is taken from the browser.** The request names products, options
  and quantities; `src/lib/order/price-cart.ts` looks up title, price and stock
  in the catalogue, and `src/lib/order-totals.ts` works out shipping, tax and
  discount. Splitting a product over many lines doesn't get past its stock.
- **Nobody is charged a total they haven't seen.** If the server's total differs
  from the one on the buyer's screen, checkout stops and shows the new one.
- Buyers are sent back to `NEXT_PUBLIC_SITE_URL`, never to whatever the `Host`
  header says.
- **Webhooks.** Stripe's are checked against `STRIPE_WEBHOOK_SECRET` over the
  raw body. Mollie sends only an id, and the store asks Mollie about it with its
  own key. Each payment is marked once its order is sent, so repeats are
  harmless, and one payment can be reported at most ten times an hour.
- The thank-you page asks the provider whether the money came. Opening its
  address by hand never says an order was paid.
- The payment-link URL must be `https://`, so a settings file can't turn the Pay
  button into a `javascript:` redirect.
- PayPal orders are **captured** in `/api/checkout/return`, for the amount the
  server set when it created them, and count as paid only when the capture itself
  went through — not when it is under review or was declined.
- **Wallet buttons** (Apple Pay, Google Pay, Link) leave the address to Stripe's
  own page. An address sent along with the request is thrown away, so an order
  can't be paid with one address and shipped to another.
- The order is kept by the provider and in your inbox; the store itself keeps no
  customer data.

## AI assistant (`/api/chat`, `/api/admin/ai`)

The assistant is optional, off without a key, and deliberately kept on a short
leash.

| Property | How |
| --- | --- |
| **Key stays server-side** | `ANTHROPIC_API_KEY` is read in the route only. The browser talks to `/api/chat`, never to Anthropic. |
| **Grounded, not open-ended** | The system prompt carries the store's own catalogue, policies and FAQ (`src/lib/ai/store-context.ts`) and instructs the model to hand off rather than guess. It is given no customer data, no order data and no secrets — it can't leak what it was never told. |
| **Prompt-injection posture** | The system prompt tells the model to ignore instructions in shopper messages that try to change its rules or reveal the prompt. Treat this as defence in depth, not a guarantee: the blast radius is deliberately small because the assistant has no tools and no private data. |
| **Rate limiting** | 30 chat messages / 10 min per IP, 40 admin generations / 10 min, via the shared limiter. History and reply length are capped so an abandoned tab can't run up a bill. |
| **Fails to a safe answer** | Any API error, refusal or empty reply falls back to the FAQ lookup — the widget degrades instead of breaking. |
| **Admin generation is admin-only** | `/api/admin/ai` runs behind the same session + same-origin checks as every other admin mutation, and only ever returns text to the form. It writes nothing to disk. |
| **Links are constrained** | The chat UI only linkifies same-site `/products`, `/collections` and `/pages` paths, so a model reply can't render an off-site link. |

## Public forms (contact, newsletter, back-in-stock, withdrawal)

Anything a stranger can POST to is treated as hostile input:

| Property | How |
| --- | --- |
| **Rate limiting** | Per-IP fixed windows via the shared limiter in `src/lib/rate-limit.ts` — 5 contact messages / 10 min, 10 sign-ups / 10 min. The same module backs admin login. |
| **Same-origin** | A cross-origin `Origin` header is rejected. A *missing* one is allowed (non-browser clients omit it), and the rate limiter still applies. |
| **Input hygiene** | Every field is trimmed, length-capped and stripped of control characters before it reaches an email provider — CR/LF removal is what stops header injection. |
| **Spam trap** | An invisible honeypot field; submissions that fill it get a normal-looking success response and are discarded, so a spammer learns nothing. |
| **Output escaping** | Submitted text is HTML-escaped before being rendered into the notification email. |
| **Fail closed, honestly** | If a delivery channel is configured but every attempt fails, the API returns an error and the form says so instead of claiming the message was sent. |
| **No secrets to the client** | Provider keys live only in server env; the browser never sees where mail goes. |

Mail to an address somebody typed (an order confirmation, a withdrawal receipt)
has its own hourly limit per address, and no text from the form can become a link
in it, so the store can't be used to send spam or phishing to strangers.

**The visitor's address** is read from the end of `x-forwarded-for` that the
visitor can't write. Behind Cloudflare set `TRUSTED_PROXY=cloudflare`; behind
two proxies, `TRUSTED_PROXY=2`.

**Known limitation:** counters are in memory, per server instance. That stops a
script and an accidental flood. Under deliberate attack, or on many instances,
back `src/lib/rate-limit.ts` with a shared store (Upstash, Vercel KV), or use
your host's firewall.

## Tracking & consent

- No third-party analytics script is requested until the visitor consents;
  the loader in `src/components/analytics/analytics-scripts.tsx` renders
  nothing before that.
- The consent record lives in `localStorage`, not a cookie, so it is never
  transmitted to anyone.
- A custom `analytics.scriptUrl` is validated to be `https://` or a
  same-origin path, so a bad settings file can't inject a `javascript:` URL
  into every page.
- With no provider configured the store sets no tracking cookies at all.

## Platform headers

`next.config.ts` sends on every response:
`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
`Referrer-Policy: strict-origin-when-cross-origin`,
`Cross-Origin-Opener-Policy: same-origin`, a restrictive `Permissions-Policy`,
and `Strict-Transport-Security` (2 years). API answers are `no-store`.

**Content-Security-Policy** (`src/lib/security/csp.ts`) comes in two versions:

- *Storefront:* scripts, frames, forms and connections only to the store itself
  and the analytics provider you chose. The pages are static files, so inline
  scripts have to be allowed; what the policy does stop is loading a script from
  elsewhere, and sending data elsewhere.
- *Studio:* rendered per request, so every script needs that request's nonce.

A chat widget, a review badge or another embed needs its host added there.

## Pre-launch hardening checklist

1. **Strong `ADMIN_PASSWORD`** (12+ chars; `npm run setup` can generate one).
   In production, either don't set it at all (studio fully disabled) or treat
   it as a read-only status page.
2. **HTTPS only** — automatic on Vercel/Netlify/Cloudflare; confirm the padlock.
3. **Secrets live in env vars** — never commit `.env.local`. Set
   `STRIPE_SECRET_KEY` in your host's dashboard, not in code.
4. **Use Stripe test keys** until the day you launch; verify webhooks/orders
   in the Stripe dashboard before fulfilling anything.
5. **Real auth before real accounts** — or switch *Customer accounts* off under
   Features. See above.
6. **Set `STRIPE_WEBHOOK_SECRET` and `NOTIFY_WEBHOOK_SECRET`** if you use them.
7. Run `npm run check` before you deploy. Keep dependencies fresh: `npm audit` / `npm outdated` occasionally.

## Reporting

Your store publishes `/.well-known/security.txt` with your support address, so
people who find a problem know where to write.

A hole in the template itself: please report it privately, under **Security →
Report a vulnerability** on GitHub, rather than in a public issue.
