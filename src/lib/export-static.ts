import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, unlinkSync } from 'fs';
import { join } from 'path';
import type { Prisma, PrismaClient } from '@prisma/client';
import { calculateQualityScore, getHeatScore, isHot, selectFeaturedIds } from './processor/calculator';
import { hasCompleteAiAnalysis, isExportableItem, isMetadataOnlySource, parseAiScores } from './pipeline/content';
import { loadSources } from './sources';
import { CHANNEL_KEYS, domainOfChannel, domainOfItem, normalizeChannel } from './taxonomy';
import type { SourceHealth } from './pipeline/source-health';

type DbItem = Prisma.ItemGetPayload<{ include: { source: true } }>;

export interface StaticExportOptions {
  now?: Date;
  health?: SourceHealth[];
  outputDir?: string;
}

export interface ExportItem {
  id: string;
  titleEn: string;
  titleZh: string;
  summaryZh: string;
  featuredReason: string;
  url: string;
  source: { name: string; nameZh: string; tier: string; sourceType: string };
  sourceId: string;
  species: string;
  category: string;
  subcategory: string;
  techTags: string;
  qualityScore: number;
  multiSourceCount: number;
  isFeatured: boolean;
  isHot: boolean;
  heatScore: number;
  publishedAt: string;
}

function sanitizeHtml(html: string): string {
  return html
    .replace(/<(script|style|iframe|embed|object|form)[\s\S]*?<\/\1>/gi, '')
    .replace(/\son\w+\s*=\s*(["']).*?\1/gi, '')
    .replace(/\son\w+\s*=\s*[^\s>]+/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/data:\s*text\/html/gi, '');
}

function xml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function toListItem(item: DbItem, qualityScore: number, hot: boolean, heatScore: number): ExportItem {
  // subcategory / category 在出口处归一到 v2 频道键与域。
  // 历史数据里的旧键（pig、cattle…）不再外泄到前端，页面的 normalizeChannel
  // 因此变成幂等兜底而不是必需逻辑；species 不动，它有自己的收敛规则。
  const channel = normalizeChannel(item.subcategory);
  return {
    id: item.id,
    titleEn: item.titleEn,
    titleZh: item.titleZh || '',
    summaryZh: item.summaryZh || '',
    featuredReason: item.featuredReason || '',
    url: item.url,
    source: { name: item.source.name, nameZh: item.source.nameZh, tier: item.source.tier, sourceType: item.source.sourceType },
    sourceId: item.sourceId,
    species: item.species,
    category: domainOfChannel(channel),
    subcategory: channel,
    techTags: item.techTags || '',
    qualityScore,
    multiSourceCount: item.multiSourceCount,
    isFeatured: false,
    isHot: hot,
    heatScore,
    publishedAt: item.publishedAt?.toISOString() || '',
  };
}

/** 网页、RSS、JSON API 都从这次计算读取，避免规则漂移。 */
export async function exportStaticData(prisma: PrismaClient, options: StaticExportOptions = {}) {
  const now = options.now ?? new Date();
  const outDir = options.outputDir ?? join(process.cwd(), 'public', 'data');
  mkdirSync(outDir, { recursive: true });
  const config = loadSources();
  const metadataSourceIds = new Set(config.sources.filter(isMetadataOnlySource).map(source => source.id));
  const candidates = await prisma.item.findMany({
    where: { isRelevant: true },
    include: { source: true },
    orderBy: { publishedAt: 'desc' },
  });
  const allItems = candidates.filter(item => isExportableItem(item, metadataSourceIds.has(item.sourceId)));

  const normalized = allItems.map(item => {
    const scores = parseAiScores(item.aiScores);
    const qualityScore = scores ? calculateQualityScore(scores, item.source.tier, item.multiSourceCount) : item.qualityScore;
    const heatScore = scores ? getHeatScore(qualityScore, item.multiSourceCount, item.publishedAt, now) : 0;
    const hot = scores ? isHot(qualityScore, item.multiSourceCount, item.publishedAt, now) : false;
    return { item, qualityScore, hot, heatScore };
  });
  await Promise.all(normalized.filter(({ item, qualityScore, hot }) => item.qualityScore !== qualityScore || item.isHot !== hot).map(({ item, qualityScore, hot }) =>
    prisma.item.update({ where: { id: item.id }, data: { qualityScore, isHot: hot } }),
  ));

  const items = normalized.map(({ item, qualityScore, hot, heatScore }) => toListItem(item, qualityScore, hot, heatScore));
  const featuredEligibleIds = new Set(allItems.filter(hasCompleteAiAnalysis).map(item => item.id));
  const featuredIds = selectFeaturedIds(items.filter(item => featuredEligibleIds.has(item.id)));
  for (const item of items) item.isFeatured = featuredIds.has(item.id);
  const itemMap = new Map(items.map(item => [item.id, item]));

  writeFileSync(join(outDir, 'items.json'), JSON.stringify(items, null, 2));
  writeFileSync(join(outDir, 'item-ids.json'), JSON.stringify(items.map(item => item.id)));

  // 精选页专用数据：只含精选，客户端刷新不必拉全量 items.json。
  // 精选已在上面按「域 + tier」算好，这里只是按质量分排个序。
  const featuredItems = items
    .filter(item => item.isFeatured)
    .sort((a, b) => b.qualityScore - a.qualityScore || a.publishedAt.localeCompare(b.publishedAt));
  writeFileSync(join(outDir, 'featured-items.json'), JSON.stringify(featuredItems, null, 2));

  const detailDir = join(outDir, 'items');
  mkdirSync(detailDir, { recursive: true });
  const validIds = new Set(items.map(item => item.id));
  if (existsSync(detailDir)) {
    for (const file of readdirSync(detailDir)) {
      if (file.endsWith('.json') && !validIds.has(file.slice(0, -5))) unlinkSync(join(detailDir, file));
    }
  }
  for (const item of allItems) {
    const metadataOnly = metadataSourceIds.has(item.sourceId);
    const detail = {
      ...itemMap.get(item.id),
      // 公众号只导出标题、AI 摘要和原文链接；历史正文也不重新公开。
      contentFull: metadataOnly ? '' : item.contentFull || '',
      translationZh: metadataOnly ? '' : item.translationZh || '',
      images: metadataOnly ? [] : (() => { try { return item.images ? JSON.parse(item.images) : []; } catch { return []; } })(),
      author: metadataOnly ? '' : item.author || '',
      contentHtml: metadataOnly ? '' : item.contentHtml ? sanitizeHtml(item.contentHtml) : '',
      scrapeMethod: metadataOnly ? 'metadata_only' : item.scrapeMethod || 'rss',
    };
    writeFileSync(join(detailDir, `${item.id}.json`), JSON.stringify(detail, null, 2));
  }

  const hotItems = items.filter(item => item.isHot).sort((a, b) => b.heatScore - a.heatScore || b.qualityScore - a.qualityScore).slice(0, 5);
  writeFileSync(join(outDir, 'hot-items.json'), JSON.stringify(hotItems, null, 2));
  // 按域统计：精选页的大类 tab 与后续「域级」报表都读这里，避免前端自己按频道聚合
  const domains: Record<string, { items: number; featured: number }> = {
    livestock: { items: 0, featured: 0 },
    crop: { items: 0, featured: 0 },
    companion: { items: 0, featured: 0 },
    aggtech: { items: 0, featured: 0 },
  };
  for (const item of items) {
    const domain = domains[domainOfItem(item)];
    domain.items += 1;
    if (item.isFeatured) domain.featured += 1;
  }

  const stats = {
    sources: config.sources.length,
    items: items.length,
    featured: items.filter(item => item.isFeatured).length,
    hot: hotItems.length,
    lastUpdated: now.toISOString(),
    domains,
  };
  writeFileSync(join(outDir, 'stats.json'), JSON.stringify(stats, null, 2));

  // 频道清单来自 taxonomy，历史数据里的旧键（pig/cattle…）由 normalizeChannel 归一到新频道
  for (const channel of CHANNEL_KEYS) {
    const matches = (item: ExportItem) => normalizeChannel(item.subcategory) === channel;
    const subset = items.filter(matches);
    writeFileSync(join(outDir, `items-${channel}.json`), JSON.stringify(subset, null, 2));
    writeFileSync(join(outDir, `hot-items-${channel}.json`), JSON.stringify(hotItems.filter(matches), null, 2));
  }

  // 清掉 v1 残留的频道文件（items-pig.json 等），否则旧路由删了但数据还在
  const validChannelFiles = new Set(
    CHANNEL_KEYS.flatMap((channel) => [`items-${channel}.json`, `hot-items-${channel}.json`]),
  );
  for (const file of readdirSync(outDir)) {
    const isChannelFile = file.endsWith('.json') && (file.startsWith('items-') || file.startsWith('hot-items-'));
    if (isChannelFile && !validChannelFiles.has(file)) unlinkSync(join(outDir, file));
  }

  // 频道规模：空态页要显示「已接入 N 个信源 / 数据更新时间」，不能靠前端猜。
  // sources 优先按「实际向该频道供过稿的源」统计——只按 defaultSubcategory 会得出
  // 「aquaculture 0 个源却有 123 篇」这种自相矛盾的数（那批稿来自 general 源，靠 AI 分类归位）。
  // 频道为空时才退回「默认指向该频道的源数」，那正是空态页该展示的「准备接多少源」。
  const channelStats: Record<string, { items: number; sources: number; lastUpdated: string }> = {};
  for (const channel of CHANNEL_KEYS) {
    const inChannel = items.filter((item) => normalizeChannel(item.subcategory) === channel);
    const contributing = new Set(inChannel.map((item) => item.sourceId).filter(Boolean));
    const configured = config.sources.filter(
      (source: any) => normalizeChannel(source.defaultSubcategory) === channel,
    ).length;
    channelStats[channel] = {
      items: inChannel.length,
      sources: contributing.size || configured,
      lastUpdated: now.toISOString(),
    };
  }
  writeFileSync(join(outDir, 'channel-stats.json'), JSON.stringify(channelStats, null, 2));

  const apiDir = join(outDir, 'api', 'v1');
  mkdirSync(apiDir, { recursive: true });
  writeFileSync(join(apiDir, 'items.json'), JSON.stringify({ version: 1, generatedAt: now.toISOString(), items }, null, 2));
  writeFileSync(join(apiDir, 'stats.json'), JSON.stringify(stats, null, 2));
  writeFileSync(join(apiDir, 'sources.json'), JSON.stringify({ version: 1, sources: config.sources.map(source => ({
    id: source.id, name: source.name, nameZh: source.nameZh, tier: source.tier,
    sourceType: source.sourceType, category: source.defaultCategory,
  })) }, null, 2));

  const previousHealth = new Map<string, SourceHealth>();
  const healthPath = join(outDir, 'source-health.json');
  if (existsSync(healthPath)) {
    try {
      for (const entry of JSON.parse(readFileSync(healthPath, 'utf-8')) as SourceHealth[]) previousHealth.set(entry.id, entry);
    } catch { /* 损坏的健康文件由本轮状态替换 */ }
  }
  const currentHealth = new Map((options.health ?? []).map(entry => [entry.id, entry]));
  const health = config.sources.map(source => {
    const current = currentHealth.get(source.id);
    const previous = previousHealth.get(source.id);
    if (current?.status === 'skipped' && previous) {
      return { ...current, lastAttemptAt: previous.lastAttemptAt, lastSuccessAt: previous.lastSuccessAt };
    }
    return current ?? previous ?? {
      id: source.id, name: source.name, status: 'empty' as const, itemCount: 0,
      lastAttemptAt: null, lastSuccessAt: null, error: null,
    };
  });
  writeFileSync(healthPath, JSON.stringify(health, null, 2));

  const latestDate = items.find(item => item.publishedAt)?.publishedAt.slice(0, 10);
  const daily = {
    date: latestDate ?? now.toISOString().slice(0, 10),
    items: items.filter(item => item.publishedAt.startsWith(latestDate ?? ''))
      .sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured) || b.qualityScore - a.qualityScore).slice(0, 10),
  };
  writeFileSync(join(outDir, 'daily-brief.json'), JSON.stringify(daily, null, 2));

  const siteUrl = (process.env.SITE_URL || 'https://zero-ting-glitch.github.io/smartstocknews').replace(/\/$/, '');
  const feedItems = items.filter(item => item.publishedAt).slice(0, 50);
  const feed = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>SmartStock 智慧农业</title><link>${xml(siteUrl)}</link><description>智慧农业资讯与 AI 摘要</description><lastBuildDate>${now.toUTCString()}</lastBuildDate>${feedItems.map(item => `<item><title>${xml(item.titleZh || item.titleEn)}</title><link>${xml(item.url)}</link><guid isPermaLink="false">${xml(item.id)}</guid><pubDate>${new Date(item.publishedAt).toUTCString()}</pubDate><description>${xml(item.summaryZh)}</description></item>`).join('')}</channel></rss>`;
  writeFileSync(join(outDir, 'feed.xml'), feed);

  return { items: items.length, featured: featuredIds.size, hot: hotItems.length, health };
}
