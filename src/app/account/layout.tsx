import { notFound } from 'next/navigation';
import { siteConfig } from '@/config/site';

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  if (!siteConfig.features.accounts) notFound();
  return children;
}
