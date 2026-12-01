/** AI 五维评分。所有分数都约束在 0–100。 */
export interface AIScores {
  relevance: number;
  importance: number;
  novelty: number;
  readability: number;
  actionability: number;
}

export interface RankableItem {
  id: string;
  qualityScore: number;
  source: { tier: string };
  /** 域：精选按域分别计算，避免宠物内容挤占农业精选名额（SPEC 12.7） */
  category?: string;
}

/** 精选是内容质量门槛 + tier 内限量，不再由组件自行猜测。 */
export const FEATURED_THRESHOLD = 75;
export const TIER_PERCENTILE: Record<string, number> = {
  T1: 0.30,
  'T1.5': 0.20,
  T2: 0.15,
};
/**
 * 小样本保护：分组后某 tier 样本不足这个数时，百分位会严重失真
 * （20 篇取前 30% = 6 篇），改为只用更高的绝对阈值，不设名额。
 */
export const FEATURED_MIN_SAMPLE = 10;
export const FEATURED_SMALL_SAMPLE_THRESHOLD = 80;

const TIER_BONUS: Record<string, number> = { T1: 4, 'T1.5': 2, T2: 0 };

function clampScore(value: unknown): number {
  const score = Number(value);
  return Number.isFinite(score) ? Math.min(100, Math.max(0, score)) : 0;
}

/**
 * 质量分以内容本身为主，信源等级和多源印证只做小幅加分。
 * 旧算法把 T2 内容直接乘 0.4，使优质内容也永远无法达到精选线。
 */
export function calculateQualityScore(
  aiScores: AIScores,
  sourceTier: string,
  multiSourceCount = 1,
): number {
  const values = [
    aiScores.relevance,
    aiScores.importance,
    aiScores.novelty,
    aiScores.readability,
    aiScores.actionability,
  ].map(clampScore);
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  const independentSources = Math.max(1, Math.floor(multiSourceCount));
  const corroborationBonus = Math.min(independentSources - 1, 3) * 2;
  return Math.round(Math.min(100, average + (TIER_BONUS[sourceTier] ?? 0) + corroborationBonus) * 10) / 10;
}

export function isFeatured(qualityScore: number, _sourceTier?: string): boolean {
  return qualityScore >= FEATURED_THRESHOLD;
}

/** 热点热度：多源对数加分，24 小时近似半衰；过期文章不能占榜。 */
export function getHeatScore(
  qualityScore: number,
  multiSourceCount: number,
  publishedAt: Date | string | null,
  now = new Date(),
): number {
  if (!publishedAt) return 0;
  const published = publishedAt instanceof Date ? publishedAt : new Date(publishedAt);
  const ageHours = Math.max(0, (now.getTime() - published.getTime()) / 3_600_000);
  if (!Number.isFinite(ageHours) || ageHours > 48) return 0;
  const corroboration = Math.log2(Math.max(1, multiSourceCount)) * 12;
  return Math.round((qualityScore + corroboration - ageHours * 1.5) * 10) / 10;
}

export function isHot(
  qualityScore: number,
  multiSourceCount: number,
  publishedAt: Date | string | null,
  now = new Date(),
): boolean {
  if (getHeatScore(qualityScore, multiSourceCount, publishedAt, now) <= 0) return false;
  return qualityScore >= 82 || multiSourceCount >= 2;
}

/**
 * 唯一的精选计算入口，列表与详情共用同一批结果。
 *
 * v2 起按「域 + tier」分组：畜牧业、种植业、伴侣动物各自取自己的百分位，
 * 共享同一套评分与 tier 机制但不跨域抢名额（SPEC 12.7）。
 * 「全部」页不参与计算，直接取各域精选的并集，否则会出现
 * 「在全部里是精选、在自己域里不是」的自相矛盾。
 */
export function selectFeaturedIds<T extends RankableItem>(items: T[]): Set<string> {
  const byGroup = new Map<string, T[]>();
  for (const item of items) {
    const groupKey = `${item.category || 'aggtech'}|${item.source.tier}`;
    const group = byGroup.get(groupKey) ?? [];
    group.push(item);
    byGroup.set(groupKey, group);
  }

  const selected = new Set<string>();
  for (const [groupKey, group] of byGroup) {
    const tier = groupKey.split('|')[1] ?? 'T2';

    // 小样本：百分位失真，只用更严格的绝对阈值
    if (group.length < FEATURED_MIN_SAMPLE) {
      for (const item of group) {
        if (item.qualityScore >= FEATURED_SMALL_SAMPLE_THRESHOLD) selected.add(item.id);
      }
      continue;
    }

    const quota = Math.max(1, Math.floor(group.length * (TIER_PERCENTILE[tier] ?? 0.15)));
    const ranked = [...group].sort((a, b) => b.qualityScore - a.qualityScore || a.id.localeCompare(b.id));
    for (const item of ranked.slice(0, quota)) {
      if (isFeatured(item.qualityScore, tier)) selected.add(item.id);
    }
  }
  return selected;
}
