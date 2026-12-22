'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { forgetOrders } from '@/lib/order-history';
import { forgetDetails } from '@/lib/saved-details';

export function SettingsPanel() {
  const { user, update, remove } = useAuth();
  const { t } = useStore();
  const { toast } = useUI();
  const router = useRouter();
  const [first, setFirst] = useState(user?.firstName ?? '');
  const [last, setLast] = useState(user?.lastName ?? '');
  const [confirming, setConfirming] = useState(false);
  if (!user) return null;

  return (
    <div className="space-y-6">
      <form
        className="rounded-card border border-line bg-surface p-6"
        onSubmit={(e) => {
          e.preventDefault();
          update({ firstName: first, lastName: last });
          toast({ title: 'Changes saved', variant: 'success' });
        }}
      >
        <h2 className="font-serif text-xl">Personal details</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <Field label="First name" value={first} onChange={setFirst} autoComplete="given-name" required />
          <Field label="Last name" value={last} onChange={setLast} autoComplete="family-name" />
          <Field label={t('checkout.email')} value={user.email} type="email" disabled />
        </div>
        <button type="submit" className="btn-primary mt-6">Save changes</button>
      </form>

      <section className="rounded-card border border-sale/30 bg-surface p-6">
        <h2 className="font-serif text-xl text-sale">Delete account</h2>
        <p className="mt-2 text-sm text-ink-soft">
          Removes the account, your saved address and your order history from this browser. The store keeps its own record of
          orders already placed.
        </p>
        {confirming ? (
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                forgetDetails();
                forgetOrders();
                remove();
                router.push('/');
              }}
              className="btn bg-sale px-6 py-3 text-white"
            >
              Yes, delete it
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="btn-ghost">Keep it</button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="btn mt-4 border border-sale/40 px-6 py-3 text-sale hover:bg-sale hover:text-white"
          >
            Delete my account
          </button>
        )}
      </section>
    </div>
  );
}

function Field({
  label,
  onChange,
  ...props
}: { label: string; onChange?: (value: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'>) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-ink-soft">{label}</span>
      <input
        className="input text-base disabled:opacity-60 sm:text-sm"
        maxLength={100}
        onChange={(e) => onChange?.(e.target.value)}
        {...props}
      />
    </label>
  );
}
