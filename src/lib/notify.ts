import { createHmac } from 'node:crypto';
import { siteConfig } from '@/config/site';
import { CUSTOMER_MAIL_LIMIT, rateLimitById } from '@/lib/rate-limit';
import { isHttpsUrl } from '@/lib/security/urls';

/* ==========================================================================
   OUTBOUND DELIVERY — where form submissions actually go.

   Orders, contact messages, newsletter sign-ups, back-in-stock requests and
   withdrawals all leave the server through this module. A store that quietly
   loses customer messages is worse than one with no contact form.

   Two channels, both optional, both used if configured:

     1. EMAIL via Resend  — RESEND_API_KEY + CONTACT_TO_EMAIL.
        The least-effort option: a free Resend account, one API key, done.

     2. WEBHOOK           — NOTIFY_WEBHOOK_URL.
        A JSON POST to anything: Zapier, Make, n8n, Slack, a Google Sheet,
        your own backend, a CRM. This is the escape hatch that keeps the
        template from marrying one vendor.

   A third kind of mail goes the other way, to the CUSTOMER (an order
   confirmation, a withdrawal receipt): see sendCustomerMail below.

   With neither configured the store runs in DEMO MODE: submissions are
   validated and logged server-side, `delivered` comes back false, and the
   Launch Checklist in the Admin Studio flags it so nobody ships a live shop
   with a contact form pointed at nothing.
   ========================================================================== */

export type NotifyKind = 'contact' | 'newsletter' | 'order' | 'restock' | 'withdrawal' | 'test';

export interface NotifyPayload {
  kind: NotifyKind;
  subject: string;
  /** Ordered field label → value pairs. Rendered into the email and the JSON. */
  fields: { label: string; value: string }[];
  /** Where a human should reply, when the submission carries an address. */
  replyTo?: string;
  /** Machine-readable extra for the webhook, e.g. the full order. */
  details?: unknown;
}

export interface NotifyResult {
  /** True when at least one channel accepted the payload. */
  delivered: boolean;
  /** True when no channel is configured at all — the demo-mode signal. */
  demo: boolean;
  /** Channels that accepted it, for logging. */
  channels: string[];
  /** Channels that were configured but errored. */
  failed: string[];
}

/* ---- Configuration probes ------------------------------------------------- */

function env(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
}

export function emailConfigured(): boolean {
  return !!env('RESEND_API_KEY') && !!env('CONTACT_TO_EMAIL');
}

/**
 * The webhook, if it is one we will post customer data to: https only. Plain
 * http is allowed while developing, for a receiver on your own machine.
 */
function webhookUrl(): string | undefined {
  const url = env('NOTIFY_WEBHOOK_URL');
  if (!url) return undefined;
  if (isHttpsUrl(url)) return url;
  if (process.env.NODE_ENV !== 'production' && /^http:\/\//i.test(url)) return url;
  console.error('[notify] NOTIFY_WEBHOOK_URL is ignored: it must be an https:// address');
  return undefined;
}

export function webhookConfigured(): boolean {
  return !!webhookUrl();
}

/**
 * True when the store can write to its customers. That takes a sender on a
 * domain you have verified: Resend's own onboarding address only reaches you.
 */
export function customerMailConfigured(): boolean {
  return !!env('RESEND_API_KEY') && !!env('CONTACT_FROM_EMAIL');
}

/** True when submissions have somewhere to go. Used by the Launch Checklist. */
export function notificationsConfigured(): boolean {
  return emailConfigured() || webhookConfigured();
}

/* ---- Rendering ------------------------------------------------------------ */

/** Minimal HTML escaping — submissions are untrusted and land in an inbox. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderText(payload: NotifyPayload): string {
  const lines = payload.fields.map((f) => `${f.label}: ${f.value}`);
  return `${payload.subject}\n\n${lines.join('\n')}\n\n— sent from ${siteConfig.name}`;
}

export function renderHtml(payload: NotifyPayload): string {
  const rows = payload.fields
    .map(
      (f) =>
        `<tr><td style="padding:6px 16px 6px 0;vertical-align:top;color:#666;white-space:nowrap">${escapeHtml(
          f.label,
        )}</td><td style="padding:6px 0;vertical-align:top;white-space:pre-wrap">${escapeHtml(
          f.value,
        )}</td></tr>`,
    )
    .join('');
  return [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.55;color:#1a1816">',
    `<h2 style="margin:0 0 16px;font-size:18px">${escapeHtml(payload.subject)}</h2>`,
    `<table style="border-collapse:collapse">${rows}</table>`,
    `<p style="margin:24px 0 0;font-size:12px;color:#999">Sent from ${escapeHtml(siteConfig.name)}</p>`,
    '</div>',
  ].join('');
}

/* ---- Channels ------------------------------------------------------------- */

/** Abort any channel that hangs so a slow provider can't hold the request. */
const TIMEOUT_MS = 8000;

function withTimeout(): { signal: AbortSignal; done: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  return { signal: controller.signal, done: () => clearTimeout(timer) };
}

interface Mail {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

/** The store's name as a sender, without the characters that end a name. */
function senderName(): string {
  return siteConfig.name.replace(/["<>@,;:\\\r\n]/g, ' ').trim() || 'Store';
}

async function resend(mail: Mail): Promise<boolean> {
  const apiKey = env('RESEND_API_KEY');
  if (!apiKey) return false;

  // Resend requires a verified sender. onboarding@resend.dev works out of the
  // box on a fresh account (it can only deliver to your own address), which
  // is exactly what someone testing the template needs.
  const from = env('CONTACT_FROM_EMAIL') ?? 'onboarding@resend.dev';
  const { signal, done } = withTimeout();

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${senderName()} <${from}>`,
        to: [mail.to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
      }),
      signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    done();
  }
}

async function sendEmail(payload: NotifyPayload): Promise<boolean> {
  const to = env('CONTACT_TO_EMAIL');
  if (!to) return false;
  return resend({
    to,
    subject: payload.subject,
    html: renderHtml(payload),
    text: renderText(payload),
    // Replying in the inbox goes to the customer, not to the robot.
    replyTo: payload.replyTo,
  });
}

/**
 * Write to a customer. The address was typed into a form by someone, so it is
 * capped per address: this must not become a way to fill a stranger's inbox.
 */
export async function sendCustomerMail(mail: Omit<Mail, 'replyTo'>): Promise<boolean> {
  if (!customerMailConfigured()) return false;
  if (!rateLimitById(CUSTOMER_MAIL_LIMIT, mail.to.trim().toLowerCase()).ok) return false;
  return resend({ ...mail, replyTo: siteConfig.email });
}

/**
 * Proof that a post came from this store: an HMAC over the time and the body.
 * The secret itself never travels, and an old post can't be replayed. To check
 * it, compute HMAC-SHA256(secret, `${t}.${rawBody}`) and compare with v1.
 */
export function signWebhook(body: string, secret: string, now = Date.now()): string {
  const t = Math.floor(now / 1000);
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
}

async function sendWebhook(payload: NotifyPayload): Promise<boolean> {
  const url = webhookUrl();
  if (!url) return false;
  const { signal, done } = withTimeout();
  const secret = env('NOTIFY_WEBHOOK_SECRET');
  const body = JSON.stringify({
    kind: payload.kind,
    subject: payload.subject,
    store: siteConfig.name,
    receivedAt: new Date().toISOString(),
    replyTo: payload.replyTo,
    // Both shapes: `fields` keeps label + order for humans, `data` is the
    // flat object most automation tools want to map onto columns.
    fields: payload.fields,
    data: Object.fromEntries(payload.fields.map((f) => [f.label, f.value])),
    details: payload.details,
    // Slack and Discord both render this key, so a raw webhook URL from
    // either one produces a readable message with no extra glue.
    text: renderText(payload),
  });

  try {
    const res = await fetch(url, {
      method: 'POST',
      // Never follow a redirect: customer data goes where you said, or nowhere.
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        ...(secret ? { 'X-Webhook-Signature': signWebhook(body, secret) } : {}),
        // Receivers that compare the old plain header keep working if you ask.
        ...(secret && env('NOTIFY_WEBHOOK_PLAIN_SECRET') === '1' ? { 'X-Webhook-Secret': secret } : {}),
      },
      body,
      signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    done();
  }
}

/* ---- Entry point ---------------------------------------------------------- */

/**
 * Deliver a submission to every configured channel. Never throws — a form
 * should not 500 because an email provider is having a bad day; the caller
 * decides what to tell the visitor based on `delivered`.
 */
export async function notify(payload: NotifyPayload): Promise<NotifyResult> {
  if (!notificationsConfigured()) {
    // Demo mode. Log it so a local run still shows the data arriving.
    console.info(`[notify:demo] ${renderText(payload).replace(/\n/g, ' | ')}`);
    return { delivered: false, demo: true, channels: [], failed: [] };
  }

  const attempts: { name: string; run: Promise<boolean> }[] = [];
  if (emailConfigured()) attempts.push({ name: 'email', run: sendEmail(payload) });
  if (webhookConfigured()) attempts.push({ name: 'webhook', run: sendWebhook(payload) });

  const results = await Promise.all(attempts.map((a) => a.run));
  const channels = attempts.filter((_, i) => results[i]).map((a) => a.name);
  const failed = attempts.filter((_, i) => !results[i]).map((a) => a.name);

  if (failed.length) {
    console.error(`[notify] ${payload.kind}: ${failed.join(', ')} failed to deliver`);
  }

  return { delivered: channels.length > 0, demo: false, channels, failed };
}
