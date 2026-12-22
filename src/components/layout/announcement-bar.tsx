'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { siteConfig } from '@/config/site';
import { useStore } from '@/components/providers/store-provider';
import { Countdown } from '@/components/ui/countdown';
import { fillAnnouncements } from '@/lib/announcement';
import { quoteShipping } from '@/lib/shipping';
import { formatMoney } from '@/lib/utils';

const freeOver = quoteShipping(0).freeOver;

export function AnnouncementBar() {
  const { currency } = useStore();
  const items = fillAnnouncements(siteConfig.announcements, freeOver ? formatMoney(freeOver, currency) : null);
  const [index, setIndex] = useState(0);
  // Stands still while somebody is reading it, or has tabbed to its link.
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (items.length <= 1 || held) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % items.length), 5000);
    return () => clearInterval(id);
  }, [items.length, held]);

  const current = items[index];
  if (!current) return null;

  return (
    <div className="relative z-40 bg-ink text-canvas">
      <div className="container-page flex h-10 items-center justify-between gap-4 text-xs">
        {/* Left: countdown (desktop) */}
        <div className="hidden w-72 items-center gap-2 whitespace-nowrap text-canvas/70 md:flex">
          <Countdown to={siteConfig.countdownTo} label={siteConfig.countdownLabel} className="text-canvas" />
        </div>

        {/* Center: rotating message */}
        <div
          className="flex min-w-0 flex-1 items-center justify-center gap-2"
          onMouseEnter={() => setHeld(true)}
          onMouseLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
        >
          {items.length > 1 && (
            <button
              onClick={() => setIndex((i) => (i - 1 + items.length) % items.length)}
              aria-label="Previous announcement"
              className="hidden text-canvas/60 transition-colors hover:text-canvas sm:block"
            >
              <ChevronLeft size={15} />
            </button>
          )}
          <div className="min-w-0 overflow-hidden">
            <AnimatePresence mode="wait">
              <motion.div
                key={index}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                className="flex h-5 items-center justify-center"
              >
                {current.href ? (
                  <Link href={current.href} className="truncate font-medium tracking-wide hover:underline">
                    {current.text}
                  </Link>
                ) : (
                  <span className="truncate font-medium tracking-wide">{current.text}</span>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
          {items.length > 1 && (
            <button
              onClick={() => setIndex((i) => (i + 1) % items.length)}
              aria-label="Next announcement"
              className="hidden text-canvas/60 transition-colors hover:text-canvas sm:block"
            >
              <ChevronRight size={15} />
            </button>
          )}
        </div>

        {/* Right: quick links (desktop) */}
        <div className="hidden w-72 items-center justify-end gap-4 text-canvas/70 md:flex">
          <Link href="/pages/shipping" className="transition-colors hover:text-canvas">
            Shipping
          </Link>
          <Link href="/pages/contact" className="transition-colors hover:text-canvas">
            Contact
          </Link>
        </div>
      </div>
    </div>
  );
}
