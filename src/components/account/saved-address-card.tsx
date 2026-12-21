'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { MapPin, Trash2 } from 'lucide-react';
import { addressLines } from '@/lib/customer';
import { forgetAddress, readAddress, type SavedAddress } from '@/lib/saved-address';

export function SavedAddressCard() {
  const [address, setAddress] = useState<SavedAddress | null | undefined>(undefined);
  useEffect(() => setAddress(readAddress()), []);

  if (address === undefined) return <div className="skeleton h-40 rounded-card" />;

  if (address === null) {
    return (
      <div className="rounded-card border border-dashed border-line px-5 py-12 text-center">
        <MapPin size={26} className="mx-auto text-ink-muted" />
        <p className="mt-4 font-medium text-ink">No saved address</p>
        <p className="mx-auto mt-1 max-w-sm text-sm text-ink-muted">
          Tick “Remember these details on this device” at checkout and it’s filled in for you next time.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-md rounded-card border border-line bg-surface p-5">
      <div className="text-sm text-ink-soft">
        {addressLines({ ...address, note: '' }).map((line, i) => (
          <p key={i} className={i === 0 ? 'font-medium text-ink' : undefined}>
            {line}
          </p>
        ))}
        <p className="mt-2 text-ink-muted">{[address.email, address.phone].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="mt-4 flex items-center gap-2">
        <Link href="/checkout" className="btn-outline px-3 py-1.5 text-xs">
          Edit at checkout
        </Link>
        <button
          type="button"
          onClick={() => {
            forgetAddress();
            setAddress(null);
          }}
          className="btn-ghost gap-1.5 px-3 py-1.5 text-xs hover:text-sale"
        >
          <Trash2 size={13} /> Remove
        </button>
      </div>
    </div>
  );
}
