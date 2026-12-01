'use client';

import { useState, useMemo } from 'react';
import { NewsCard } from './NewsCard';
import { getDateLabel } from '@/lib/utils';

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
  initialSpecies?: string;
}

const SPECIES_FILTERS = [
  { key: 'all', label: '全部' }, { key: 'pig', label: '猪' }, { key: 'poultry', label: '禽' },
  { key: 'cattle', label: '牛' }, { key: 'sheep', label: '羊' }, { key: 'field', label: '大田' },
  { key: 'fruit', label: '果蔬' }, { key: 'horticulture', label: '园艺' },
];

export function Timeline({ items = [], showFilters = false, initialSpecies }: TimelineProps) {
  const [speciesFilter, setSpeciesFilter] = useState(initialSpecies || 'all');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const sources = useMemo(() => Array.from(new Map(items.map(item => [item.sourceId, item.source])).entries())
    .sort((a, b) => a[1].nameZh.localeCompare(b[1].nameZh, 'zh-CN')), [items]);

  const filteredItems = useMemo(() => items.filter(item => {
    if (speciesFilter !== 'all' && !item.species.split(',').includes(speciesFilter) && item.subcategory !== speciesFilter) return false;
    if (sourceFilter !== 'all' && item.sourceId !== sourceFilter) return false;
    const query = searchQuery.trim().toLocaleLowerCase();
    if (query && ![item.titleEn, item.titleZh, item.summaryZh, item.source.nameZh].some(value => value?.toLocaleLowerCase().includes(query))) return false;
    return true;
  }), [items, speciesFilter, sourceFilter, searchQuery]);

  const grouped = filteredItems.reduce((acc, item) => {
    const date = item.publishedAt ? new Date(item.publishedAt) : null;
    const valid = date && !Number.isNaN(date.getTime());
    const key = valid ? date.toDateString() : 'unknown';
    if (!acc[key]) acc[key] = { date: valid ? date : new Date(0), items: [] };
    acc[key].items.push(item);
    return acc;
  }, {} as Record<string, { date: Date; items: NewsItem[] }>);
  const groups = Object.values(grouped).sort((a, b) => b.date.getTime() - a.date.getTime());

  return (
    <div>
      {showFilters && (
        <div className="filter-panel">
          <div className="m-chips" aria-label="按品类筛选">
            {SPECIES_FILTERS.map(filter => (
              <button key={filter.key} type="button" className={`m-chip ${speciesFilter === filter.key ? 'is-active' : ''}`}
                aria-pressed={speciesFilter === filter.key} onClick={() => setSpeciesFilter(filter.key)}>
                {filter.label}
              </button>
            ))}
          </div>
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
        <div className="empty-state">没有符合条件的内容，请调整筛选或搜索词。</div>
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
