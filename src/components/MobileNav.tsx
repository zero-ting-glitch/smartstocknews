'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { navChannels } from '@/lib/taxonomy';

const items: { href: string; label: string }[] = [
  { href: '/', label: '精选' },
  { href: '/all', label: '全部' },
  ...navChannels().map((channel) => ({ href: `/${channel.key}`, label: channel.name })),
];

export function MobileNav() {
  const pathname = usePathname();
  return (
    <header className="mobile-nav">
      <div className="mobile-nav-head">
        <Link href="/" className="mobile-brand" aria-label="SmartStock 首页">
          <span>Smart</span>Stock
        </Link>
        <Link href="/about" className={`mobile-about ${pathname === '/about' ? 'is-active' : ''}`}>关于</Link>
      </div>
      <nav className="mobile-nav-links" aria-label="内容频道">
        {items.map(({ href, label }) => (
          <Link key={href} href={href} className={pathname === href ? 'is-active' : ''} aria-current={pathname === href ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
