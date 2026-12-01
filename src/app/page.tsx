import { ListPageClient } from '@/components/ListPageClient';
import { getFeaturedFilters, getFeaturedItems, getHotItems, getStats } from '@/lib/static-data';
import { BASE_PATH } from '@/lib/config';

/**
 * 精选页（v2）：按大类（畜牧业 / 种植业 / 伴侣动物 / 综合）分组浏览。
 *
 * 数据只加载 featured-items.json，不再拉全量 items.json——精选在导出阶段
 * 已按域算好，页面上不需要再过滤一次，客户端刷新体积也随之变小。
 */
export default function Home() {
  return (
    <ListPageClient
      title="精选"
      subtitle="AI 筛出的高价值行业技术内容"
      initialItems={getFeaturedItems()}
      initialHotItems={getHotItems()}
      initialStats={getStats()}
      itemsUrl={`${BASE_PATH}/data/featured-items.json`}
      hotItemsUrl={`${BASE_PATH}/data/hot-items.json`}
      filters={getFeaturedFilters()}
    />
  );
}
