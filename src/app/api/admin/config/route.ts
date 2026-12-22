import { NextRequest, NextResponse } from 'next/server';
import { passwordTooWeak, requireAdmin, writesAllowed } from '@/lib/admin/auth';
import { settingsProblems } from '@/lib/admin/check-save';
import { readStoreFile, writeStoreFile } from '@/lib/admin/store-files';
import { PAYMENT_PROVIDER_CATALOG, type StoreSettings } from '@/config/settings-schema';
import { missingEnvVars } from '@/lib/payments';
import { applyStoreSettings, siteDefaults } from '@/config/site';
import { demoCatalog } from '@/lib/data/products';
import { collections } from '@/lib/data/collections';
import type { Product } from '@/lib/types';
import {
  customerMailConfigured,
  emailConfigured,
  notificationsConfigured,
  webhookConfigured,
} from '@/lib/notify';
import { readJson } from '@/lib/security/request';
import { resolveSiteUrl } from '@/lib/site-url';

/* ==========================================================================
   /api/admin/config — the Admin Studio's read/write endpoint for
   store-settings.json.

   GET  → current overrides + the effective (merged) config + catalogue
          summary + environment status. One call powers the whole studio.
   PUT  → validate and write store-settings.json. Local development only —
          the deployed site is immutable by design (see SECURITY.md).
   ========================================================================== */

// Never statically optimise this route — auth and file state are per-request.
export const dynamic = 'force-dynamic';

/** A big catalogue of texts, not a big file: images are links. */
const MAX_SETTINGS = 512 * 1024;

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });

  const settings = await readStoreFile<StoreSettings>('settings', {});
  const customProducts = await readStoreFile<Product[]>('products', []);
  const effective = applyStoreSettings(siteDefaults, settings);

  return NextResponse.json({
    settings,
    effective,
    customProducts,
    demoProducts: demoCatalog,
    collections: collections.map((c) => ({ handle: c.handle, title: c.title })),
    meta: {
      writable: writesAllowed(),
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
      // Which payment providers could actually take money right now. The
      // studio shows this next to each choice so nobody switches provider and
      // discovers the missing key only when a customer tries to pay.
      paymentProviders: PAYMENT_PROVIDER_CATALOG.map((p) => ({
        value: p.value,
        missing: missingEnvVars(p.value),
      })),
      /** True when the server has an ANTHROPIC_API_KEY for chat + copy assist. */
      aiConfigured: Boolean(process.env.ANTHROPIC_API_KEY),
      siteUrl: resolveSiteUrl(),
      siteUrlFromEnv: Boolean(
        process.env.NEXT_PUBLIC_SITE_URL ||
          process.env.VERCEL_PROJECT_PRODUCTION_URL ||
          process.env.VERCEL_URL,
      ),
      /** Shorter than the studio accepts on a public address. */
      adminPasswordWeak: passwordTooWeak(),
      /** Stripe can tell the store an order was paid. */
      stripeWebhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
      /** The store can write to its customers (verified sender). */
      customerMailConfigured: customerMailConfigured(),
      /** Outgoing webhook posts are signed. */
      webhookSigned: Boolean(process.env.NOTIFY_WEBHOOK_SECRET?.trim()),
      // Whether contact-form and newsletter submissions have anywhere to go.
      // Surfaced in the Launch Checklist — a live store whose contact form
      // drops messages is the kind of thing you find out about too late.
      notificationsConfigured: notificationsConfigured(),
      notificationChannels: [
        emailConfigured() ? 'email' : null,
        webhookConfigured() ? 'webhook' : null,
      ].filter((c): c is string => c !== null),
    },
  });
}

export async function PUT(req: NextRequest) {
  const denied = await requireAdmin(req, { mutation: true });
  if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });

  if (!writesAllowed()) {
    return NextResponse.json({ error: 'read_only' }, { status: 403 });
  }

  const parsed = await readJson(req, MAX_SETTINGS);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: parsed.status });

  const { settings } = parsed.body;
  const problems = settingsProblems(settings, await readStoreFile<Product[]>('products', []));
  if (problems.length > 0) {
    return NextResponse.json({ error: 'invalid_settings', problems }, { status: 400 });
  }

  await writeStoreFile('settings', settings);
  return NextResponse.json({ ok: true });
}
