'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const items = [
  ['/', '精选'], ['/all', '全部'], ['/pig', '猪'], ['/poultry', '禽'],
  ['/cattle', '牛'], ['/sheep', '羊'], ['/field', '大田'], ['/fruit', '果蔬'],
  ['/horticulture', '园艺'],
] as const;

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
        {items.map(([href, label]) => (
          <Link key={href} href={href} className={pathname === href ? 'is-active' : ''} aria-current={pathname === href ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
