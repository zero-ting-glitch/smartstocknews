'use client';

import { useState, useEffect, type ComponentProps, type ReactNode } from 'react';
import { Sidebar } from './Sidebar';
import { Timeline, type NewsItem } from './Timeline';
import { RightPanel } from './RightPanel';
import { BASE_PATH } from '@/lib/config';
import type { ChipFilter } from '@/lib/taxonomy';

type HotItems = NonNullable<ComponentProps<typeof RightPanel>['hotItems']>;
type Stats = ComponentProps<typeof RightPanel>['stats'];

interface ListPageClientProps {
  title: string;
  subtitle: string;
  initialItems: NewsItem[];
  initialHotItems: HotItems;
  initialStats: Stats;
  itemsUrl: string;
  hotItemsUrl: string;
  /** 筛选 chips 的声明（精选页按大类，频道页按物种，不传按频道） */
  filters?: ChipFilter[];
  /** 是否显示筛选条。频道页没有二级筛选时必须传 false，否则会退化成「全部频道」chips */
  showFilters?: boolean;
  /** 是否显示 chips 行（搜索框/信源选择仍然保留） */
  showChips?: boolean;
  /** 频道无内容时的占位块 */
  emptyState?: ReactNode;
}

export function ListPageClient(props: ListPageClientProps) {
  const { title, subtitle, initialItems, initialHotItems, initialStats, itemsUrl, hotItemsUrl, filters, showFilters = true, showChips, emptyState } = props;
  const [items, setItems] = useState<NewsItem[]>(initialItems);
  const [hotItems, setHotItems] = useState<HotItems>(initialHotItems);
  const [stats, setStats] = useState<Stats>(initialStats);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const [itemsResponse, hotResponse, statsResponse] = await Promise.all([
          fetch(itemsUrl), fetch(hotItemsUrl), fetch(`${BASE_PATH}/data/stats.json`),
        ]);
        if (!itemsResponse.ok || !hotResponse.ok || !statsResponse.ok) return;
        const [nextItems, nextHot, nextStats] = await Promise.all([itemsResponse.json(), hotResponse.json(), statsResponse.json()]);
        if (!active) return;
        setItems(nextItems);
        setHotItems(nextHot);
        setStats(nextStats);
      } catch { /* 静态首帧数据仍可用 */ }
    };
    void refresh();
    return () => { active = false; };
  }, [itemsUrl, hotItemsUrl]);

  return (
    <>
      <Sidebar />
      <main className="flex-1 min-h-screen" style={{ background: 'var(--bg-main)' }}>
        <div className="page-header">
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>
        <Timeline items={items} showFilters={showFilters} showChips={showChips} filters={filters} emptyState={emptyState} />
      </main>
      <RightPanel hotItems={hotItems} stats={stats} />
    </>
  );
}
