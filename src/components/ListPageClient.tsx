'use client';

import { useState, useEffect, useMemo, type ComponentProps } from 'react';
import { Sidebar } from './Sidebar';
import { Timeline, type NewsItem } from './Timeline';
import { RightPanel } from './RightPanel';
import { BASE_PATH } from '@/lib/config';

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
  filterFeatured?: boolean;
  initialSpecies?: string;
}

export function ListPageClient(props: ListPageClientProps) {
  const { title, subtitle, initialItems, initialHotItems, initialStats, itemsUrl, hotItemsUrl, filterFeatured = false, initialSpecies } = props;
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

  const displayItems = useMemo(() => filterFeatured ? items.filter(item => item.isFeatured) : items, [items, filterFeatured]);
  return (
    <>
      <Sidebar />
      <main className="flex-1 min-h-screen" style={{ background: 'var(--bg-main)' }}>
        <div className="page-header">
          <h1 className="page-title">{title}</h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>
        <Timeline items={displayItems} showFilters initialSpecies={initialSpecies} />
      </main>
      <RightPanel hotItems={hotItems} stats={stats} />
    </>
  );
}
