'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from '@/components/providers/auth-provider';
import { useUI } from '@/components/providers/ui-provider';

/** Password and email changes arrive with a real auth provider — the demo
 *  account has no password to change (see auth-provider.tsx). */
export function ProfileSettings() {
  const { user, updateProfile, deleteAccount } = useAuth();
  const { toast } = useUI();
  const router = useRouter();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setFirstName(user?.firstName ?? '');
    setLastName(user?.lastName ?? '');
  }, [user]);

  return (
    <div className="space-y-6">
      <form
        className="rounded-card border border-line bg-surface p-6"
        onSubmit={(e) => {
          e.preventDefault();
          updateProfile({ firstName, lastName });
          toast({ title: 'Changes saved', variant: 'success' });
        }}
      >
        <h2 className="font-serif text-xl">Personal details</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-ink-soft">First name</span>
            <input required autoComplete="given-name" className="input" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium text-ink-soft">Last name</span>
            <input autoComplete="family-name" className="input" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          </label>
        </div>
        <p className="mt-4 text-sm text-ink-muted">Signed in as {user?.email}</p>
        <button type="submit" className="btn-primary mt-6">
          Save changes
        </button>
      </form>

      <section className="rounded-card border border-sale/30 bg-surface p-6">
        <h2 className="font-serif text-xl text-sale">Delete account</h2>
        <p className="mt-2 text-sm text-ink-soft">
          Removes your account from this browser. Your order history stays on this device.
        </p>
        {confirming ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                deleteAccount();
                router.push('/');
              }}
              className="btn bg-sale px-6 py-3 text-white"
            >
              Yes, delete it
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="btn-ghost px-5 py-3">
              Keep my account
            </button>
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
