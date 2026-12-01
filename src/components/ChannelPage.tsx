import { ListPageClient } from './ListPageClient';
import { ChannelEmptyState } from './ChannelEmptyState';
import { getChannelStats, getHotItems, getSpeciesItems, getStats } from '@/lib/static-data';
import { BASE_PATH } from '@/lib/config';
import { channelDef, type ChannelKey } from '@/lib/taxonomy';

interface ChannelPageProps {
  channel: ChannelKey;
}

/**
 * 频道页通用实现。标题、副标题、二级筛选、收录标准全部来自 taxonomy，
 * 新增频道只需要在 taxonomy 加一条，再建一个三行的 page.tsx。
 */
export function ChannelPage({ channel }: ChannelPageProps) {
  const def = channelDef(channel);
  const items = getSpeciesItems(channel);
  const channelStats = getChannelStats(channel);

  return (
    <ListPageClient
      title={def.title}
      subtitle={def.subtitle}
      initialItems={items}
      initialHotItems={getHotItems(channel)}
      initialStats={getStats()}
      itemsUrl={`${BASE_PATH}/data/items-${channel}.json`}
      hotItemsUrl={`${BASE_PATH}/data/hot-items-${channel}.json`}
      filters={def.filters}
      showChips={Boolean(def.filters?.length)}
      emptyState={(
        <ChannelEmptyState
          channel={channel}
          sourceCount={channelStats?.sources}
          lastUpdated={channelStats?.lastUpdated}
        />
      )}
    />
  );
}
