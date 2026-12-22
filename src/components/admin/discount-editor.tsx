'use client';

import { Plus, Trash2 } from 'lucide-react';
import type { DiscountCode } from '@/config/site';
import { Field, NumberInput, Select, TextInput } from '@/components/admin/ui';

const KINDS: { value: DiscountCode['kind']; label: string }[] = [
  { value: 'percent', label: '% off' },
  { value: 'fixed', label: 'Amount off' },
  { value: 'freeShipping', label: 'Free shipping' },
];

export function DiscountEditor({
  value,
  onChange,
  collections,
  currency,
}: {
  value: DiscountCode[];
  onChange: (value: DiscountCode[]) => void;
  collections: { handle: string; title: string }[];
  currency: string;
}) {
  const set = (i: number, change: Partial<DiscountCode>) =>
    onChange(
      value.map((d, j) => {
        if (j !== i) return d;
        // An empty limit is no limit: leave the key out instead of storing "".
        return Object.fromEntries(
          Object.entries({ ...d, ...change }).filter(([, v]) => v !== undefined && v !== ''),
        ) as unknown as DiscountCode;
      }),
    );

  return (
    <div className="space-y-3">
      {value.map((d, i) => (
        <div key={i} className="space-y-3 rounded-xl border border-line p-4">
          <div className="flex gap-2">
            <TextInput
              value={d.code ?? ''}
              aria-label="Code"
              placeholder="CODE"
              className="max-w-44 font-medium"
              onChange={(e) => set(i, { code: e.target.value.toUpperCase().replace(/\s/g, '') })}
            />
            <TextInput
              value={d.description ?? ''}
              aria-label="Description"
              placeholder="Shown to the customer, e.g. 10% off your first order"
              onChange={(e) => set(i, { description: e.target.value })}
            />
            <button
              type="button"
              aria-label={`Remove ${d.code || 'code'}`}
              className="btn-ghost shrink-0 px-2.5 text-ink-muted hover:text-sale"
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            >
              <Trash2 size={16} />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Gives">
              <Select
                value={d.kind}
                onChange={(e) => set(i, { kind: e.target.value as DiscountCode['kind'], value: undefined })}
                options={KINDS}
              />
            </Field>
            {d.kind !== 'freeShipping' && (
              <Field label={d.kind === 'percent' ? 'Percent' : `Amount (${currency})`}>
                <NumberInput
                  min={d.kind === 'percent' ? 1 : 0}
                  max={d.kind === 'percent' ? 100 : undefined}
                  value={d.value ?? ''}
                  onChange={(v) => set(i, { value: v === '' ? undefined : v })}
                />
              </Field>
            )}
            <Field label={`Cart of at least (${currency})`}>
              <NumberInput
                min={0}
                value={d.minSubtotal ?? ''}
                onChange={(v) => set(i, { minSubtotal: v === '' || v === 0 ? undefined : v })}
              />
            </Field>
            <Field label="Only on">
              <Select
                value={d.collection ?? ''}
                onChange={(e) => set(i, { collection: e.target.value || undefined })}
                options={[
                  { value: '', label: 'Everything' },
                  ...collections.filter((c) => c.handle !== 'all').map((c) => ({ value: c.handle, label: c.title })),
                ]}
              />
            </Field>
            <Field label="From">
              <TextInput
                type="date"
                value={d.startsAt ?? ''}
                onChange={(e) => set(i, { startsAt: e.target.value || undefined })}
              />
            </Field>
            <Field label="Last day">
              <TextInput
                type="date"
                value={d.endsAt ?? ''}
                onChange={(e) => set(i, { endsAt: e.target.value || undefined })}
              />
            </Field>
          </div>
        </div>
      ))}
      <button
        type="button"
        className="btn-ghost text-sm"
        onClick={() => onChange([...value, { code: '', description: '', kind: 'percent', value: 10 }])}
      >
        <Plus size={15} /> Add discount code
      </button>
      <p className="text-xs text-ink-muted">
        A link with a code in it applies it: <code>/cart?code=YOURCODE</code>. Codes are part of the public site, so
        treat them as offers, not secrets.
      </p>
    </div>
  );
}
