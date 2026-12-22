'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { CheckoutConfig, ShippingZone } from '@/config/settings-schema';
import { COUNTRY_CODES, countryName } from '@/lib/countries';
import { Callout, Field, NumberInput, TextArea, TextInput, Toggle } from '@/components/admin/ui';

/** Shortcuts nobody should have to type. Codes per ISO 3166-1. */
const GROUPS: Record<string, string[]> = {
  EU: 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE'.split(' '),
  Nordics: 'DK FI IS NO SE'.split(' '),
};
const KNOWN = new Set(COUNTRY_CODES);

/** "dk, se, EU, *" → the codes it means, plus what it couldn't read. */
export function parseCountries(input: string): { codes: string[]; unknown: string[] } {
  const codes = new Set<string>();
  const unknown: string[] = [];
  for (const word of input.split(/[\s,;]+/).filter(Boolean)) {
    const group = Object.keys(GROUPS).find((g) => g.toLowerCase() === word.toLowerCase());
    const code = word.toUpperCase();
    if (group) GROUPS[group].forEach((c) => codes.add(c));
    else if (code === '*' || KNOWN.has(code)) codes.add(code);
    else unknown.push(word);
  }
  return { codes: [...codes], unknown };
}

/** Everything about an order apart from which provider takes the money. */
export function CheckoutOptions({
  value,
  onChange,
  freeShippingThreshold,
  currency,
  customerMailConfigured,
}: {
  value: CheckoutConfig;
  onChange: (value: CheckoutConfig) => void;
  freeShippingThreshold: number;
  currency: string;
  customerMailConfigured: boolean;
}) {
  const set = <K extends keyof CheckoutConfig>(key: K, next: CheckoutConfig[K]) => onChange({ ...value, [key]: next });
  const zones = value.shippingZones;
  const setZone = (i: number, change: Partial<ShippingZone>) =>
    set('shippingZones', zones.map((z, j) => (j === i ? { ...z, ...change } : z)));

  return (
    <div className="space-y-6">
      {/* Shipping */}
      <div className="space-y-3">
        <p className="text-sm font-medium text-ink">Shipping</p>
        {zones.length === 0 ? (
          <Field
            label={`Flat rate (${currency})`}
            hint={`To every country, free above ${freeShippingThreshold}. Add a zone below to price countries differently, or to stop selling to the rest.`}
          >
            <NumberInput
              min={0}
              step={0.05}
              value={value.shippingFlatRate}
              onChange={(v) => set('shippingFlatRate', v === '' ? 0 : v)}
            />
          </Field>
        ) : (
          <p className="text-xs text-ink-muted">
            Checkout offers only the countries listed here. The first zone is your home market: its first country is
            preselected.
          </p>
        )}
        {zones.map((zone, i) => (
          <ZoneEditor
            key={i}
            zone={zone}
            currency={currency}
            threshold={freeShippingThreshold}
            onChange={(change) => setZone(i, change)}
            onRemove={() => set('shippingZones', zones.filter((_, j) => j !== i))}
          />
        ))}
        <button
          type="button"
          className="btn-ghost text-sm"
          onClick={() =>
            set('shippingZones', [
              ...zones,
              { name: zones.length ? '' : 'Home', countries: [], rate: value.shippingFlatRate, estimate: '' },
            ])
          }
        >
          <Plus size={15} /> Add shipping zone
        </button>
        <Toggle
          checked={value.storePickup}
          onChange={(v) => set('storePickup', v)}
          label="Pickup"
          description="Let buyers collect the order themselves, free of shipping"
        />
        {value.storePickup && (
          <Field label="Where and when to collect" hint="Shown at checkout and in the order email.">
            <TextArea
              rows={2}
              value={value.pickupInstructions}
              onChange={(e) => set('pickupInstructions', e.target.value)}
              placeholder="Harbour Street 4, ring the bell. Weekdays 10–17, from the day after you order."
            />
          </Field>
        )}
      </div>

      {/* Tax */}
      <div className="space-y-3">
        <p className="text-sm font-medium text-ink">Tax</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Rate %" hint="0 hides the line — your provider or accountant may handle tax instead.">
            <NumberInput
              min={0}
              max={100}
              step={0.5}
              value={value.taxRatePercent}
              onChange={(v) => set('taxRatePercent', v === '' ? 0 : v)}
            />
          </Field>
          <div className="self-start sm:pt-6">
            <Toggle
              checked={value.pricesIncludeTax}
              onChange={(v) => set('pricesIncludeTax', v)}
              label="My prices include the tax"
              description="The rule when selling to consumers in the EU and UK"
            />
          </div>
        </div>
      </div>

      {/* Orders */}
      <div className="space-y-3">
        <p className="text-sm font-medium text-ink">Orders</p>
        <Field label={`Smallest order (${currency})`} hint="Before shipping. 0 = no minimum.">
          <NumberInput
            min={0}
            value={value.minimumOrder}
            onChange={(v) => set('minimumOrder', v === '' ? 0 : v)}
          />
        </Field>
        <Toggle
          checked={value.customerEmails}
          onChange={(v) => set('customerEmails', v)}
          label="Email buyers a confirmation"
          description="Order number, items, total and address, in the language they shopped in"
        />
        {value.customerEmails && !customerMailConfigured && (
          <Callout tone="warn">
            Not sending yet: buyers can only be written to from an address on your own domain. Verify it at Resend, then
            set <code>RESEND_API_KEY</code> and <code>CONTACT_FROM_EMAIL</code>.
          </Callout>
        )}
        <Toggle
          checked={value.expressCheckout}
          onChange={(v) => set('expressCheckout', v)}
          label="“Buy it now” button"
          description="On product pages: skips the cart and goes straight to checkout"
        />
        {value.provider === 'stripe' && (
          <Toggle
            checked={value.walletButtons}
            onChange={(v) => set('walletButtons', v)}
            label="Wallet buttons"
            description={
              value.shippingZones.length > 1
                ? 'Not shown with more than one shipping zone: the price must be known before the address is'
                : 'Apple Pay, Google Pay and Link at the top of checkout. Stripe asks for the address'
            }
          />
        )}
        <Toggle
          checked={value.paused}
          onChange={(v) => set('paused', v)}
          label="Pause orders"
          description="Holidays, a stock count, a move. People can still look around"
        />
        {value.paused && (
          <Field label="What to tell them">
            <TextInput
              value={value.pausedMessage}
              maxLength={300}
              onChange={(e) => set('pausedMessage', e.target.value)}
              placeholder="We’re on holiday and back on 8 August."
            />
          </Field>
        )}
      </div>
    </div>
  );
}

function ZoneEditor({
  zone,
  currency,
  threshold,
  onChange,
  onRemove,
}: {
  zone: ShippingZone;
  currency: string;
  threshold: number;
  onChange: (change: Partial<ShippingZone>) => void;
  onRemove: () => void;
}) {
  // What was typed is kept as typed ("EU, no"); the codes are worked out from it.
  const [draft, setDraft] = useState(zone.countries.join(', '));
  const { unknown } = parseCountries(draft);

  return (
    <div className="space-y-3 rounded-xl border border-line p-4">
      <div className="flex gap-2">
        <TextInput
          value={zone.name}
          aria-label="Zone name"
          placeholder="Zone name, e.g. Nordics"
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <button
          type="button"
          aria-label={`Remove zone ${zone.name}`}
          className="btn-ghost shrink-0 px-2.5 text-ink-muted hover:text-sale"
          onClick={onRemove}
        >
          <Trash2 size={16} />
        </button>
      </div>
      <Field label="Countries" hint="Two-letter codes, or EU, or Nordics. * means everywhere not named in another zone.">
        <TextInput
          value={draft}
          placeholder="DK, SE, NO"
          onChange={(e) => {
            setDraft(e.target.value);
            onChange({ countries: parseCountries(e.target.value).codes });
          }}
          onBlur={() => unknown.length === 0 && setDraft(zone.countries.join(', '))}
        />
      </Field>
      {unknown.length > 0 && <p className="text-xs text-sale">Not a country code: {unknown.join(', ')}</p>}
      {zone.countries.length > 0 && zone.countries.length <= 12 && (
        <p className="text-xs text-ink-muted">
          {zone.countries.map((c) => (c === '*' ? 'Everywhere else' : countryName(c))).join(', ')}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={`Rate (${currency})`}>
          <NumberInput min={0} step={0.05} value={zone.rate} onChange={(v) => onChange({ rate: v === '' ? 0 : v })} />
        </Field>
        <Field label="Free above" hint={zone.freeOver === null ? 'Never free' : `Empty = ${threshold}`}>
          <NumberInput
            min={0}
            disabled={zone.freeOver === null}
            value={zone.freeOver ?? ''}
            onChange={(v) => onChange({ freeOver: v === '' ? undefined : v })}
          />
        </Field>
        <Field label="Delivery time">
          <TextInput
            value={zone.estimate ?? ''}
            maxLength={80}
            placeholder="2–4 working days"
            onChange={(e) => onChange({ estimate: e.target.value })}
          />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-sm text-ink-soft">
        <input
          type="checkbox"
          checked={zone.freeOver === null}
          onChange={(e) => onChange({ freeOver: e.target.checked ? null : undefined })}
          className="h-4 w-4 accent-[rgb(var(--color-accent))]"
        />
        Never free to this zone
      </label>
    </div>
  );
}
