'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { DOMAINS, channelsOfDomain } from '@/lib/taxonomy';

const contentItems = [
  { href: '/', label: '精选', icon: '⚡' },
  { href: '/all', label: '全部动态', icon: '📋' },
];

const bottomItems = [
  { href: '/about', label: '关于', icon: 'ℹ️' },
];

/**
 * 导航结构由 taxonomy 生成：三个域 → 各自频道。
 * 加频道只改 taxonomy，不用回来改这个文件。
 */
export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="sidebar">
      <Link href="/" className="sidebar-logo">
        <h1 className="sidebar-title">
          <span className="sidebar-title-highlight">Smart</span>Stock
        </h1>
        <p className="sidebar-subtitle">智慧农业信息聚合</p>
      </Link>

      <nav className="flex-1">
        <div className="mb-2">
          <div className="side-group">内容</div>
          {contentItems.map(item => (
            <Link
              key={item.href}
              href={item.href}
              className={`side-link ${pathname === item.href ? 'side-link-active' : ''}`}
            >
              <span>{item.icon}</span>
              <span>{item.label}</span>
            </Link>
          ))}
        </div>

        {DOMAINS.map(domain => {
          const channels = channelsOfDomain(domain.key);
          if (channels.length === 0) return null;
          return (
            <div key={domain.key} className="mb-2">
              <div className="side-group">{domain.icon} {domain.label}</div>
              {channels.map(channel => {
                const href = `/${channel.key}`;
                return (
                  <Link
                    key={channel.key}
                    href={href}
                    className={`side-link ${pathname === href ? 'side-link-active' : ''}`}
                  >
                    <span>{channel.icon}</span>
                    <span>{channel.name}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="mt-auto pt-4" style={{ borderTop: '1px solid var(--border)' }}>
        {bottomItems.map(item => (
          <Link
            key={item.href}
            href={item.href}
            className={`side-link ${pathname === item.href ? 'side-link-active' : ''}`}
          >
            <span>{item.icon}</span>
            <span>{item.label}</span>
          </Link>
        ))}
      </div>
    </aside>
  );
}
