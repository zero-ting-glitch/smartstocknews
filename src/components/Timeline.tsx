'use client';

import { useState, useMemo, type ReactNode } from 'react';
import { NewsCard } from './NewsCard';
import { getDateLabel } from '@/lib/utils';
import {
  CHANNELS,
  matchesFilter,
  normalizeChannel,
  type ChipFilter,
} from '@/lib/taxonomy';

export interface NewsItem {
  id: string;
  titleEn: string;
  titleZh: string | null;
  url: string;
  summaryZh: string | null;
  featuredReason: string | null;
  publishedAt: string | null;
  source: { name: string; nameZh: string; tier: string; sourceType: string };
  sourceId: string;
  species: string;
  category: string;
  subcategory: string;
  techTags: string;
  qualityScore: number;
  isFeatured: boolean;
  isHot: boolean;
  heatScore: number;
  multiSourceCount: number;
}

interface TimelineProps {
  items: NewsItem[];
  showFilters?: boolean;
  /**
   * 是否显示 chips 行。默认跟随 showFilters。
   * 频道页没有二级筛选时要显式关掉，否则会退化成「全部频道」chips——
   * 读者在猪禽页看到"牛羊 0 / 水产 0"是纯噪音（搜索框仍然保留）。
   */
  showChips?: boolean;
  /**
   * 筛选 chips 的声明，三选一：
   * - 精选页传 DOMAIN_FILTERS（按大类）
   * - 频道页传 taxonomy 里该频道的 filters（按物种，二级筛选）
   * - 不传则按频道（/all 页）
   */
  filters?: ChipFilter[];
  /** 该频道完全没有内容时的占位块，取代「没有符合条件」的提示 */
  emptyState?: ReactNode;
}

const ALL_CHIP = { key: 'all', label: '全部' };

/** 单个 chip 是否命中该条目。没有 filters 时退化为「按频道」。 */
function matchesChip(item: NewsItem, chip: { key: string }, filters?: ChipFilter[]): boolean {
  if (chip.key === 'all') return true;
  const filter = filters?.find((entry) => entry.key === chip.key);
  if (!filter) return normalizeChannel(item.subcategory) === chip.key;
  return matchesFilter(item, filter);
}

export function Timeline({ items = [], showFilters = false, showChips, filters, emptyState }: TimelineProps) {
  const [filterKey, setFilterKey] = useState('all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const chipsVisible = (showChips ?? showFilters) && items.length > 0;

  const chips = useMemo(() => {
    if (filters?.length) {
      return [ALL_CHIP, ...filters.map((filter) => ({ key: filter.key, label: filter.label }))];
    }
    // 默认按频道。general 不进导航（没有独立路由），但它是最大的一类，
    // /all 必须能单独筛出来，否则读者没法定向"跨品类/综合"内容。
    const channelChips = CHANNELS
      .filter((channel) => channel.nav || channel.key === 'general')
      .map((channel) => ({ key: channel.key as string, label: channel.name }));
    return [ALL_CHIP, ...channelChips];
  }, [filters]);

  /**
   * chips 上的计数按「当前数据盘子」算（不看信源/搜索条件），
   * 目的是让人一眼看出某个大类是不是空的，而不是随筛选抖动。
   */
  const chipCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const chip of chips) {
      counts[chip.key] = chip.key === 'all'
        ? items.length
        : items.reduce((sum, item) => sum + (matchesChip(item, chip, filters) ? 1 : 0), 0);
    }
    return counts;
  }, [chips, items, filters]);

  const sources = useMemo(() => Array.from(new Map(items.map(item => [item.sourceId, item.source])).entries())
    .sort((a, b) => a[1].nameZh.localeCompare(b[1].nameZh, 'zh-CN')), [items]);

  const filteredItems = useMemo(() => items.filter(item => {
    if (filterKey !== 'all' && !matchesChip(item, { key: filterKey }, filters)) return false;
    if (sourceFilter !== 'all' && item.sourceId !== sourceFilter) return false;
    const query = searchQuery.trim().toLocaleLowerCase();
    if (query && ![item.titleEn, item.titleZh, item.summaryZh, item.source.nameZh].some(value => value?.toLocaleLowerCase().includes(query))) return false;
    return true;
  }), [items, filterKey, filters, sourceFilter, searchQuery]);

  const grouped = filteredItems.reduce((acc, item) => {
    const date = item.publishedAt ? new Date(item.publishedAt) : null;
    const valid = date && !Number.isNaN(date.getTime());
    const key = valid ? date.toDateString() : 'unknown';
    if (!acc[key]) acc[key] = { date: valid ? date : new Date(0), items: [] };
    acc[key].items.push(item);
    return acc;
  }, {} as Record<string, { date: Date; items: NewsItem[] }>);
  const groups = Object.values(grouped).sort((a, b) => b.date.getTime() - a.date.getTime());

  const activeChipLabel = chips.find((chip) => chip.key === filterKey)?.label;

  return (
    <div>
      {showFilters && items.length > 0 && (
        <div className="filter-panel">
          {chipsVisible && (
            <div className="m-chips" aria-label="按品类筛选">
              {chips.map(chip => {
                const count = chipCounts[chip.key] ?? 0;
                return (
                  <button key={chip.key} type="button"
                    className={`m-chip ${filterKey === chip.key ? 'is-active' : ''} ${count === 0 ? 'is-empty' : ''}`}
                    aria-pressed={filterKey === chip.key} onClick={() => setFilterKey(chip.key)}>
                    {chip.label}
                    <span className="m-chip-count">{count}</span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="filter-tools">
            <label className="filter-field">
              <span className="sr-only">信源</span>
              <select className="m-source-select" value={sourceFilter} onChange={event => setSourceFilter(event.target.value)}>
                <option value="all">全部信源</option>
                {sources.map(([id, source]) => <option key={id} value={id}>{source.nameZh}</option>)}
              </select>
            </label>
            <label className="filter-field m-search">
              <span className="sr-only">搜索标题、摘要或信源</span>
              <input type="search" className="m-search-input" placeholder="搜索标题、摘要或信源" value={searchQuery}
                onChange={event => setSearchQuery(event.target.value)} />
            </label>
            <span className="filter-count" aria-live="polite">{filteredItems.length} 篇</span>
          </div>
        </div>
      )}

      {groups.length === 0 ? (
        items.length === 0 && emptyState
          ? <>{emptyState}</>
          : (
            <div className="empty-state">
              {filterKey === 'all'
                ? '没有符合条件的内容，请调整筛选或搜索词。'
                : `「${activeChipLabel}」下暂无内容。`}
            </div>
          )
      ) : groups.map(group => {
        const label = getDateLabel(group.date);
        return (
          <section key={group.date.toDateString()} className="m-daygroup">
            <div className="m-daybar">
              <span className="m-daybar-main">{label.main}</span>
              {label.sub && <span className="m-daybar-sub">{label.sub}</span>}
            </div>
            <div>{group.items.map(item => <NewsCard key={item.id} item={item} />)}</div>
          </section>
        );
      })}
    </div>
  );
}
