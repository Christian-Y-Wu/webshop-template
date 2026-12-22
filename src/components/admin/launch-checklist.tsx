'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Circle, ExternalLink } from 'lucide-react';
import { PAYMENT_PROVIDER_CATALOG } from '@/config/settings-schema';
import { cn } from '@/lib/utils';
import type { AdminConfig } from '@/components/admin/use-admin-config';

/* ==========================================================================
   LAUNCH CHECKLIST — the guided path from "cloned the template" to "live
   store". Auto items are computed from the real configuration, so they tick
   themselves as you work; manual items persist per-browser.
   ========================================================================== */

interface Item {
  id: string;
  label: string;
  detail: string;
  /** undefined = manual checkbox; boolean = computed automatically */
  done?: boolean;
  href?: string;
  external?: boolean;
  /** Offer “Send a test” next to it. */
  test?: boolean;
}

interface Group {
  title: string;
  items: Item[];
}

function buildGroups(c: AdminConfig): Group[] {
  const e = c.effective;
  const social = Object.values(e.social).filter(Boolean);
  const defaultSocial = ['https://instagram.com', 'https://tiktok.com', 'https://pinterest.com', 'https://youtube.com', 'https://facebook.com'];
  const hasOwnProducts = c.customProducts.length > 0;

  const provider = e.checkout.provider;
  const providerLabel = PAYMENT_PROVIDER_CATALOG.find((p) => p.value === provider)?.label ?? provider;
  const paymentMissing = c.meta.paymentProviders?.find((p) => p.value === provider)?.missing ?? [];
  const paymentReady =
    provider === 'paymentLink'
      ? Boolean(e.checkout.paymentLinkUrl.trim())
      : provider === 'invoice'
        ? c.meta.notificationsConfigured
        : provider !== 'demo' && paymentMissing.length === 0;

  return [
    {
      title: 'Brand & content',
      items: [
        {
          id: 'name',
          label: 'Store name and tagline set',
          detail: 'Replace the AURA demo branding with your own.',
          done: e.name !== 'AURA' && e.tagline !== 'Considered essentials for a beautiful everyday.',
          href: '/admin#brand',
        },
        {
          id: 'email',
          label: 'Real support email',
          detail: 'Shown in the footer and used by customers to reach you.',
          done: !e.email.includes('aura-store.com') && !e.email.includes('example.com'),
          href: '/admin#contact',
        },
        {
          id: 'announcements',
          label: 'Announcement bar reviewed',
          detail: 'The rotating messages above the header should match your actual offers.',
          href: '/admin#announcements',
        },
        {
          id: 'hero-copy',
          label: 'Homepage copy is yours',
          detail: 'The hero headline and founder story ship as placeholder copy — rewrite them in your own words.',
          done:
            e.hero.heading !== 'Considered essentials for a beautiful everyday' &&
            e.story.founderName !== 'Elena Marlowe',
          href: '/admin#homepage',
        },
        {
          id: 'home-sections',
          label: 'Homepage sections reviewed',
          detail: 'Switch off any section you don’t need (story, Instagram, journal…) — a shorter page that fits your brand beats a longer one that doesn’t.',
          href: '/admin#homepage',
        },
        {
          id: 'legal',
          label: 'Policy pages reviewed',
          detail: 'Shipping, returns, privacy and terms ship with placeholder copy — replace before charging real customers (src/lib/data/pages.ts).',
          href: '/pages/shipping',
          external: true,
        },
        {
          id: 'accounts',
          label: 'Customer accounts decided',
          detail: e.features.accounts
            ? 'Accounts are on, and they are a demo: they live in each visitor’s browser, without passwords. Switch them off under Features, or connect a real sign-in service first.'
            : 'Off: people check out as guests, and nobody has to remember a password.',
          done: !e.features.accounts,
          href: '/admin#features',
        },
        {
          id: 'withdrawal',
          label: 'EU withdrawal form',
          detail: e.features.withdrawalForm
            ? 'On, with a link in the footer. Try it once and check that the message reaches you.'
            : 'Off. Shops selling online to consumers in the EU have had to offer one since 19 June 2026.',
          done: e.features.withdrawalForm,
          href: '/pages/withdraw',
          external: true,
        },
        {
          id: 'trust-honest',
          label: 'Trust numbers are honest',
          detail: 'The rating and review counts are demo placeholders — set them to your real numbers or zero. Fabricated social proof is illegal in many markets.',
          href: '/admin#trust',
        },
      ],
    },
    {
      title: 'Products',
      items: [
        {
          id: 'own-product',
          label: 'At least one product of your own',
          detail: 'Add it in the product manager or duplicate a demo entry.',
          done: hasOwnProducts,
          href: '/admin/products',
        },
        {
          id: 'demo-hidden',
          label: 'Demo catalogue hidden',
          detail: 'Once your products are in, hide the placeholder catalogue.',
          done: e.hideDemoCatalog,
          href: '/admin#catalogue',
        },
        {
          id: 'featured',
          label: 'Featured product is yours',
          detail: 'The homepage hero should sell your product, not a demo sweater.',
          done: c.customProducts.some((p) => p.slug === e.featuredProductSlug),
          href: '/admin#mode',
        },
        {
          id: 'reviews-real',
          label: 'Reviews come from customers',
          detail: 'Reviews on the demo products are samples and never appear on yours. Add real ones on the product as they arrive.',
          done: hasOwnProducts && e.hideDemoCatalog,
          href: '/admin/products',
        },
        {
          id: 'photos',
          label: 'Real product photos',
          detail: 'Generated placeholders look elegant but sell nothing — add photo URLs to your product images.',
          done: hasOwnProducts && c.customProducts.every((p) => p.images.some((i) => i.src)),
          href: '/admin/products',
        },
      ],
    },
    {
      title: 'Payments',
      items: [
        {
          id: 'provider',
          label: 'Payment provider chosen',
          detail:
            e.checkout.provider === 'demo'
              ? 'Checkout is in demo mode: orders go nowhere and nobody is charged. Pick Stripe, PayPal, Mollie, a payment link or bank transfer.'
              : `Using ${providerLabel}.${
                  paymentMissing.length
                    ? ` Still missing ${paymentMissing.join(' and ')} — add it to your environment or nothing can be charged.`
                    : ' Keys are set on this environment; remember to set them on your host too.'
                }`,
          done: paymentReady,
          href: '/admin#payments',
        },
        {
          id: 'test-order',
          label: 'Test checkout end-to-end',
          detail:
            'Place a sandbox order and confirm you land on the success page. Stripe: card 4242 4242 4242 4242. PayPal: a sandbox buyer account. Mollie: pick “paid” on the test screen.',
          href: '/checkout',
          external: true,
        },
        ...(provider === 'stripe'
          ? [
              {
                id: 'stripe-webhook',
                label: 'Stripe tells the store about payments',
                detail: c.meta.stripeWebhookConfigured
                  ? 'STRIPE_WEBHOOK_SECRET is set. Paid orders are mailed to you, also when the buyer closes the tab.'
                  : 'In Stripe → Developers → Webhooks, add https://your-domain/api/webhooks/stripe with the events checkout.session.completed and checkout.session.async_payment_succeeded, and set STRIPE_WEBHOOK_SECRET. Until then, orders are only visible in Stripe.',
                done: c.meta.stripeWebhookConfigured,
                href: 'https://dashboard.stripe.com/webhooks',
                external: true,
              },
            ]
          : []),
        {
          id: 'customer-mail',
          label: 'Buyers get an order confirmation',
          detail: !e.checkout.customerEmails
            ? 'Switched off under Payments & checkout. In the EU a buyer must get a confirmation they can keep, so make sure your provider sends one.'
            : c.meta.customerMailConfigured
              ? 'Sent from your own address, in the language they shopped in.'
              : 'Verify your domain at Resend, then set RESEND_API_KEY and CONTACT_FROM_EMAIL (an address on that domain).',
          done: e.checkout.customerEmails && c.meta.customerMailConfigured,
          href: '/admin#payments',
        },
        {
          id: 'tax-shipping',
          label: 'Shipping and tax match reality',
          detail: `Currently ${
            e.checkout.shippingZones.length
              ? `${e.checkout.shippingZones.length} shipping zone${e.checkout.shippingZones.length > 1 ? 's' : ''}`
              : `${e.checkout.shippingFlatRate} ${e.defaultCurrency} shipping to every country below ${e.freeShippingThreshold}`
          }, and ${e.checkout.taxRatePercent}% tax ${
            e.checkout.pricesIncludeTax ? 'already inside your prices' : 'added on top'
          }. Selling to consumers in the EU or UK? Prices must include the tax.`,
          href: '/admin#payments',
        },
        {
          id: 'discounts',
          label: 'Discount codes reviewed',
          detail: 'WELCOME10 and FREESHIP ship enabled by default — keep, change or remove them.',
          href: '/admin#discounts',
        },
      ],
    },
    {
      title: 'Assistant',
      items: [
        {
          id: 'chat-decided',
          label: 'Chat widget decision made',
          detail: e.features.liveChat
            ? c.meta.aiConfigured && e.ai.enabled
              ? 'On, answering with Claude from your catalogue, policies and FAQ.'
              : 'On, answering from your FAQ only. Add ANTHROPIC_API_KEY for real conversation, or leave it — FAQ answers never fabricate.'
            : 'Switched off. Turn it on under Features if you want shoppers to be able to ask questions.',
          done: true,
          href: '/admin#ai',
        },
        {
          id: 'faq-real',
          label: 'FAQ answers are yours',
          detail:
            'The assistant answers from src/lib/data/faq.ts and your policy pages. Whatever is wrong in there will be repeated confidently to customers.',
          href: '/admin#ai',
        },
        {
          id: 'chat-tested',
          label: 'Asked it three real questions',
          detail:
            'Open the widget on the storefront and ask what a customer would — sizing, delivery, a refund. Check that it hands off instead of guessing.',
          href: '/',
          external: true,
        },
      ],
    },
    {
      title: 'Customer messages',
      items: [
        {
          id: 'inbox',
          label: 'Contact form reaches you',
          detail: c.meta.notificationsConfigured
            ? `Delivering via ${c.meta.notificationChannels.join(' + ')}. Send yourself a test message to confirm.`
            : 'Set RESEND_API_KEY + CONTACT_TO_EMAIL (or NOTIFY_WEBHOOK_URL) in your host’s environment. Until you do, the contact form and newsletter sign-ups are only logged server-side — customer messages will be lost.',
          done: c.meta.notificationsConfigured,
          test: true,
        },
        {
          id: 'test-message',
          label: 'Test message received',
          detail: 'Submit the contact form on the live site and confirm it lands in your inbox — including that Reply goes back to the customer.',
          href: '/pages/contact',
          external: true,
        },
        {
          id: 'newsletter-list',
          label: 'Newsletter addresses are being kept',
          detail: 'Sign-ups arrive through the same channel. Point the webhook at a spreadsheet or your email tool so the list builds itself.',
          done: c.meta.notificationsConfigured,
        },
      ],
    },
    {
      title: 'SEO & social',
      items: [
        {
          id: 'url',
          label: 'Public URL configured',
          detail: c.meta.siteUrlFromEnv
            ? `Resolving from the environment: ${c.meta.siteUrl}`
            : 'Set NEXT_PUBLIC_SITE_URL (or deploy to Vercel, where it resolves automatically). Canonicals, sitemap and OG images depend on it.',
          done: c.meta.siteUrlFromEnv || !e.url.includes('example.com'),
          href: '/admin#seo',
        },
        {
          id: 'social-links',
          label: 'Social profiles linked',
          detail: 'Point the footer icons at your actual profiles (or clear them).',
          done: social.length > 0 && !social.some((u) => defaultSocial.includes(u)),
          href: '/admin#social',
        },
        {
          id: 'og-preview',
          label: 'Share preview checked',
          detail: 'Paste your URL into a share-preview tool (e.g. opengraph.xyz) and confirm the card looks right — the OG image is generated from your brand automatically.',
        },
        {
          id: 'search-console',
          label: 'Submitted to Google Search Console',
          detail: 'Verify the domain and submit /sitemap.xml so indexing starts on day one.',
        },
        {
          id: 'analytics',
          label: 'Analytics connected',
          detail:
            e.analytics.provider === 'none'
              ? 'Pick a provider so you can see what visitors actually do. Plausible is the least-effort privacy-compliant option; GA4 is free and the most powerful.'
              : `Using ${e.analytics.provider}. Confirm your first visits are showing up in its dashboard.`,
          done: e.analytics.provider !== 'none' && e.analytics.siteId.trim().length > 0,
          href: '/admin#analytics',
        },
        {
          id: 'consent',
          label: 'Cookie consent decided',
          detail:
            e.analytics.provider === 'none'
              ? 'No tracking configured, so no banner is shown and nothing is required of you.'
              : e.consent.enabled
                ? 'The banner is on — analytics loads only after a visitor agrees. Check the privacy policy link points somewhere real.'
                : 'The banner is OFF and analytics runs for every visitor. That is only lawful if you sell nowhere that requires prior consent (the EU and UK both do).',
          done: e.analytics.provider === 'none' || e.consent.enabled,
          href: '/admin#analytics',
        },
      ],
    },
    {
      title: 'Security & go-live',
      items: [
        {
          id: 'admin-pw',
          label: 'Strong admin password (12+ chars)',
          detail: c.meta.adminPasswordWeak
            ? 'ADMIN_PASSWORD is shorter than 12 characters. A deployed store refuses to open the studio with it.'
            : 'ADMIN_PASSWORD protects this studio. Use one you use nowhere else.',
          done: !c.meta.adminPasswordWeak,
        },
        {
          id: 'webhook-signed',
          label: 'Outgoing webhook signed',
          detail: !c.meta.notificationChannels.includes('webhook')
            ? 'No webhook in use, so there is nothing to sign.'
            : c.meta.webhookSigned
              ? 'Posts to your webhook carry a signature. Have the receiving end check X-Webhook-Signature.'
              : 'Set NOTIFY_WEBHOOK_SECRET so the receiving end can tell your store’s orders from somebody else’s.',
          done: !c.meta.notificationChannels.includes('webhook') || c.meta.webhookSigned,
        },
        {
          id: 'https',
          label: 'Deployed behind HTTPS',
          detail: 'Vercel/Netlify/Cloudflare give you this automatically; confirm the padlock on your domain.',
        },
        {
          id: 'commit',
          label: 'Configuration committed',
          detail: 'store-settings.json and custom-products.json are part of the repo — commit them so the deploy matches what you built here.',
        },
        {
          id: 'lighthouse',
          label: 'Lighthouse pass',
          detail: 'Run Lighthouse (Chrome DevTools) on the deployed homepage — expect strong scores out of the box; investigate anything below 90.',
        },
      ],
    },
  ];
}

/** Sends a marked test through every channel an order would take. */
function TestMessage() {
  const [state, setState] = useState<'idle' | 'busy' | 'sent' | 'failed'>('idle');

  async function send() {
    setState('busy');
    try {
      const res = await fetch('/api/admin/test-notification', { method: 'POST' });
      const data = await res.json();
      setState(res.ok && data.delivered ? 'sent' : 'failed');
    } catch {
      setState('failed');
    }
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-3 text-xs" role="status">
      <button type="button" onClick={send} disabled={state === 'busy'} className="btn-outline px-4 py-1.5 text-xs">
        {state === 'busy' ? 'Sending…' : 'Send a test'}
      </button>
      {state === 'sent' && <span className="text-success">Sent. It should be in your inbox within a minute.</span>}
      {state === 'failed' && (
        <span className="text-sale">Nobody accepted it. Check the keys, and the server log for the reason.</span>
      )}
    </div>
  );
}

const STORAGE_KEY = 'aura:launch-checklist';

export function LaunchChecklist({ config }: { config: AdminConfig }) {
  const groups = useMemo(() => buildGroups(config), [config]);
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      setManual(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}'));
    } catch {
      /* ignore */
    }
    setHydrated(true);
  }, []);

  const toggle = (id: string) => {
    setManual((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const isDone = (item: Item) => (item.done !== undefined ? item.done : hydrated && !!manual[item.id]);
  const all = groups.flatMap((g) => g.items);
  const doneCount = all.filter(isDone).length;
  const pct = Math.round((doneCount / all.length) * 100);

  return (
    <div className="space-y-6">
      {/* Progress */}
      <div className="rounded-card border border-line bg-surface p-6">
        <div className="flex items-end justify-between">
          <div>
            <p className="font-serif text-3xl">{pct}%</p>
            <p className="text-sm text-ink-muted">
              {doneCount} of {all.length} launch steps complete
            </p>
          </div>
          {pct === 100 && <p className="text-sm font-medium text-success">Ready for lift-off 🚀</p>}
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-pill bg-surface-muted">
          <div
            className="h-full rounded-pill bg-accent transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {groups.map((group) => (
        <section key={group.title} className="rounded-card border border-line bg-surface p-6">
          <h2 className="font-serif text-xl">{group.title}</h2>
          <ul className="mt-4 divide-y divide-line">
            {group.items.map((item) => {
              const done = isDone(item);
              const auto = item.done !== undefined;
              return (
                <li key={item.id} className="flex items-start gap-3 py-3.5">
                  {auto ? (
                    <span className={cn('mt-0.5 shrink-0', done ? 'text-success' : 'text-ink-muted')}>
                      {done ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                    </span>
                  ) : (
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={done}
                      onClick={() => toggle(item.id)}
                      className={cn('mt-0.5 shrink-0 transition-colors', done ? 'text-success' : 'text-ink-muted hover:text-ink')}
                      aria-label={item.label}
                    >
                      {done ? <CheckCircle2 size={20} /> : <Circle size={20} />}
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className={cn('text-sm font-medium', done ? 'text-ink-muted line-through' : 'text-ink')}>
                      {item.label}
                      {auto && (
                        <span className="ml-2 rounded bg-surface-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-ink-muted">
                          auto
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{item.detail}</p>
                    {item.test && item.done && <TestMessage />}
                  </div>
                  {item.href && (
                    <Link
                      href={item.href}
                      target={item.external ? '_blank' : undefined}
                      className="btn-ghost shrink-0 px-2.5 text-xs"
                    >
                      {item.external ? <ExternalLink size={14} /> : 'Fix'}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
