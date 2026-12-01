import { DOMAIN_LABELS, channelDef, type ChannelKey } from '@/lib/taxonomy';

interface ChannelEmptyStateProps {
  channel: ChannelKey;
  /** 该方向已接入的信源数，来自导出的 channel-stats.json */
  sourceCount?: number;
  /** 本页数据的生成时间（ISO）。不是"最近成功采集"，所以界面上写「数据更新」 */
  lastUpdated?: string | null;
}

function formatUpdated(value?: string | null): string {
  if (!value) return '待首次采集';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '待首次采集';
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hour = String(date.getHours()).padStart(2, '0');
  const minute = String(date.getMinutes()).padStart(2, '0');
  return `${month}月${day}日 ${hour}:${minute}`;
}

/**
 * 频道空态（SPEC 12.9）。
 * 新频道初期必然低产，空白页会让访问者判断站点已死；
 * 交代状态、标准和采集时间，至少说明这里有人在维护。
 */
export function ChannelEmptyState({ channel, sourceCount, lastUpdated }: ChannelEmptyStateProps) {
  const def = channelDef(channel);
  // 有专属源的频道说「正在接入」，没有的（如观赏鱼、异宠）不能假装在接——
  // 那会印出「已接入 0 个信源」，读者只会判断这里没人管。
  const hasOwnSources = (sourceCount ?? 0) > 0;
  return (
    <div className="channel-empty">
      <div className="channel-empty-icon" aria-hidden="true">{def.icon}</div>
      <h2 className="channel-empty-title">{def.name}频道内容积累中</h2>
      <p className="channel-empty-lead">
        {hasOwnSources
          ? `正在接入${DOMAIN_LABELS[def.domain]}方向的信源，按固定标准筛选，暂时没有符合条件的内容。`
          : `该方向暂未接入专属信源，相关内容会从${DOMAIN_LABELS[def.domain]}其他频道与泛科技信源中筛出。`}
      </p>
      <dl className="channel-empty-meta">
        <div>
          <dt>收录标准</dt>
          <dd>{def.standard}</dd>
        </div>
        <div>
          <dt>已接入信源</dt>
          <dd>
            {typeof sourceCount !== 'number'
              ? '接入中'
              : hasOwnSources ? `${sourceCount} 个` : '暂无专属源'}
          </dd>
        </div>
        <div>
          <dt>数据更新</dt>
          <dd>{formatUpdated(lastUpdated)}</dd>
        </div>
      </dl>
    </div>
  );
}
