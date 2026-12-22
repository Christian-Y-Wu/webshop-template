'use client';

import Link from 'next/link';
import { ArrowRight, Heart, MapPin, Package, Settings } from 'lucide-react';
import { AccountShell } from '@/components/account/account-shell';
import { useAuth } from '@/components/providers/auth-provider';
import { siteConfig } from '@/config/site';
import { useStore } from '@/components/providers/store-provider';

/** The way to everything the account area has. */
export function AccountDashboard() {
  const { user } = useAuth();
  const { wishlist, hydrated } = useStore();

  return (
    <AccountShell
      title={user ? `Hello, ${user.firstName}` : 'Hello'}
      description="Welcome back to your account."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Tile href="/account/orders" icon={Package} title="Orders" text="Find an order, or order the same again" />
        {siteConfig.features.wishlist && (
          <Tile
            href="/wishlist"
            icon={Heart}
            title={`Wishlist${hydrated && wishlist.length ? ` (${wishlist.length})` : ''}`}
            text="Pieces you’ve saved to revisit"
          />
        )}
        <Tile href="/account/addresses" icon={MapPin} title="Address" text="Filled in for you at checkout" />
        <Tile href="/account/settings" icon={Settings} title="Settings" text="Your name, or delete the account" />
      </div>
    </AccountShell>
  );
}

function Tile({ href, icon: Icon, title, text }: { href: string; icon: typeof Heart; title: string; text: string }) {
  return (
    <Link
      href={href}
      className="group flex items-center gap-4 rounded-card border border-line bg-surface p-5 hover:border-ink"
    >
      <Icon size={20} className="shrink-0 text-accent" aria-hidden />
      <span className="flex-1">
        <span className="block font-medium text-ink">{title}</span>
        <span className="block text-sm text-ink-muted">{text}</span>
      </span>
      <ArrowRight size={18} className="text-ink-muted transition-transform group-hover:translate-x-1" aria-hidden />
    </Link>
  );
}
