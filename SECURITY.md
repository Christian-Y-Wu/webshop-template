# Security

How AURA is secured, what the template does and doesn't protect, and the
hardening checklist before you take real customers' money.

## The security model in one paragraph

The deployed storefront is **immutable and (almost) stateless**: products and
configuration are compiled in at build time, there is no database, no runtime
admin surface that can change the live site, and the only server code paths
are checkout and its payment webhooks, the public forms, the chat assistant
and the Admin Studio API (which refuses writes outside local development). What doesn't exist can't be
hacked — that is the template's main defence.

## Admin Studio (`/admin`)

| Property | How |
| --- | --- |
| **Off by default** | The studio only exists when `ADMIN_PASSWORD` is set. A fresh deploy exposes nothing. |
| **Login protection** | Rate-limited (5 attempts / 15 min / IP), constant-time password comparison — no brute-forcing, no timing side channel. |
| **Sessions** | Signed HMAC-SHA256 tokens in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in production), 8-hour expiry. No session store to leak. Changing the password invalidates all sessions. |
| **Route protection** | `src/middleware.ts` verifies the signature on every `/admin` request; API routes re-verify server-side. |
| **CSRF** | Mutating admin APIs additionally require a same-origin `Origin` header. |
| **Writes are dev-only** | Saving settings/products writes source files, which only works (and only makes sense) under `npm run dev` on your machine. A production deployment is **read-only by design** — even a stolen admin session cannot change the live store. |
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
- **Prices come from the catalogue, not the request.** `src/lib/pricing.ts`
  looks up every line by product id and size, and rejects unknown products,
  unknown sizes and quantities above the stock in the catalogue.
- **Totals are recomputed server-side** from the store's own settings in
  `src/lib/order-totals.ts`. The browser sends the total it showed only so the
  server can refuse when the two differ.
- **The success page doesn't trust its own URL.** `/checkout/success` asks the
  provider whether the payment went through, and says so plainly when it can't
  tell.
- Discount codes are re-validated against the store config, so a tampered
  request can't invent one.
- Client-supplied values are type-checked, clamped and capped (line count,
  quantity, address fields) before anything is created.
- **Webhooks:** Stripe calls are verified against `STRIPE_WEBHOOK_SECRET` on
  the raw body. Mollie's calls are unsigned by design, so only the payment id
  is read from them and everything else is fetched from Mollie's API.
- The payment-link URL is validated as `https://` at save time — a settings
  file can't turn the Pay button into a `javascript:` redirect.
- PayPal orders are **captured** in `/api/checkout/return` before the buyer is
  shown a success page, and the capture's own status decides whether the order
  is paid, pending or failed; a re-submitted return URL is treated as already-paid
  rather than double-charging.
- **Known limitation:** stock is a number compiled into the build. Checkout
  refuses more than it says, but nothing counts it down, so two buyers can both
  get the last one until you update it. Connect a real inventory before you
  sell scarce items at scale.
- **Known limitation:** webhooks can arrive more than once. Mollie payments are
  marked once the order is sent, but Stripe events aren't, so an order email
  can come twice. Match the reference before fulfilling.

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

## Public forms (`/api/contact`, `/api/newsletter`, `/api/restock`, `/api/reviews`)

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

**Known limitation:** rate-limit counters are in-memory and per-instance, and
`x-forwarded-for` is spoofable. This blunts casual abuse and accidental
floods — it is not an authentication boundary. Back it with a shared store
(Vercel KV, Upstash) if you scale to multiple instances or come under
deliberate attack.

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

`next.config.mjs` sends on every response:
`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`,
`Referrer-Policy: strict-origin-when-cross-origin`, a restrictive
`Permissions-Policy`, and `Strict-Transport-Security` (2 years).

## Pre-launch hardening checklist

1. **Strong `ADMIN_PASSWORD`** (12+ chars; `npm run setup` can generate one).
   In production, either don't set it at all (studio fully disabled) or treat
   it as a read-only status page.
2. **HTTPS only** — automatic on Vercel/Netlify/Cloudflare; confirm the padlock.
3. **Secrets live in env vars** — never commit `.env.local`. Set
   `STRIPE_SECRET_KEY` in your host's dashboard, not in code.
4. **Use Stripe test keys** until the day you launch; verify webhooks/orders
   in the Stripe dashboard before fulfilling anything.
5. **Real auth before real accounts** — see "Customer accounts" above.
6. **Real inventory before scale** — see "Checkout" above.
7. Keep dependencies fresh. CI fails on a high-severity advisory in anything
   the store ships; `npm audit` shows the rest.

## Reporting

This is a template; if you find a security issue in it, please open a GitHub
issue (or contact the maintainer privately for anything sensitive).
