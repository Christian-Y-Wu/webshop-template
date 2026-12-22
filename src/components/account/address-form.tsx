'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { countryOptions } from '@/lib/countries';
import type { TranslationKey } from '@/lib/i18n/dictionaries';
import { EMPTY_DETAILS, forgetDetails, readSavedDetails, saveDetails, type Details } from '@/lib/saved-details';
import { homeCountry, shippableCountries } from '@/lib/shipping';

const FIELDS: { name: Exclude<keyof Details, 'country' | 'note'>; label: TranslationKey; autoComplete: string; type?: string }[] = [
  { name: 'name', label: 'checkout.name', autoComplete: 'name' },
  { name: 'email', label: 'checkout.email', autoComplete: 'email', type: 'email' },
  { name: 'line1', label: 'checkout.line1', autoComplete: 'address-line1' },
  { name: 'line2', label: 'checkout.line2', autoComplete: 'address-line2' },
  { name: 'postalCode', label: 'checkout.postalCode', autoComplete: 'postal-code' },
  { name: 'city', label: 'checkout.city', autoComplete: 'address-level2' },
  { name: 'region', label: 'checkout.region', autoComplete: 'address-level1' },
  { name: 'phone', label: 'checkout.phone', autoComplete: 'tel', type: 'tel' },
];

/** The address checkout fills in for you. Kept on this device, nowhere else. */
export function AddressForm() {
  const { locale, t } = useStore();
  const { toast } = useUI();
  const id = useId();
  const [details, setDetails] = useState<Details>(EMPTY_DETAILS);
  const [saved, setSaved] = useState(false);
  const countries = useMemo(() => countryOptions(shippableCountries(), locale), [locale]);

  useEffect(() => {
    const stored = readSavedDetails();
    setSaved(Object.keys(stored).length > 0);
    setDetails({ ...EMPTY_DETAILS, country: homeCountry(), ...stored });
  }, []);

  return (
    <form
      className="rounded-card border border-line bg-surface p-6"
      onSubmit={(e) => {
        e.preventDefault();
        saveDetails(details);
        setSaved(true);
        toast({ title: 'Address saved', description: 'Checkout fills it in for you.', variant: 'success' });
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <div key={f.name}>
            <label htmlFor={`${id}-${f.name}`} className="mb-1.5 block text-xs font-medium text-ink-soft">
              {t(f.label)}
            </label>
            <input
              id={`${id}-${f.name}`}
              type={f.type ?? 'text'}
              autoComplete={f.autoComplete}
              maxLength={200}
              value={details[f.name]}
              onChange={(e) => setDetails((d) => ({ ...d, [f.name]: e.target.value }))}
              className="input text-base sm:text-sm"
            />
          </div>
        ))}
        <div>
          <label htmlFor={`${id}-country`} className="mb-1.5 block text-xs font-medium text-ink-soft">
            {t('checkout.country')}
          </label>
          <select
            id={`${id}-country`}
            autoComplete="country"
            value={details.country}
            onChange={(e) => setDetails((d) => ({ ...d, country: e.target.value }))}
            className="input text-base sm:text-sm"
          >
            <option value="">{t('checkout.chooseCountry')}</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>{c.name}</option>
            ))}
          </select>
        </div>
      </div>
      <p className="mt-5 text-xs text-ink-muted">Saved in this browser only. Don’t save it on a shared computer.</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="submit" className="btn-primary">Save address</button>
        {saved && (
          <button
            type="button"
            onClick={() => {
              forgetDetails();
              setDetails({ ...EMPTY_DETAILS, country: homeCountry() });
              setSaved(false);
              toast({ title: 'Address removed from this device' });
            }}
            className="btn-ghost hover:text-sale"
          >
            <Trash2 size={15} aria-hidden /> Remove
          </button>
        )}
      </div>
    </form>
  );
}
