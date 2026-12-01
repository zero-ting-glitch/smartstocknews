import { load } from 'cheerio';

export interface FeedEntryLike {
  contentSnippet?: string;
  content?: string;
  summary?: string;
  'content:encoded'?: string;
}

export interface CollectableSource {
  rssUrl?: string | null;
  listUrl?: string | null;
  sourceType?: string;
  skipContentScrape?: boolean;
  localOnly?: boolean;
}

/** RSS 摘要不等于正文：统一去标签、解码实体、压空白并限长。 */
export function cleanMetadata(value: unknown, maxLength = 500): string {
  if (typeof value !== 'string' || !value.trim()) return '';
  const $ = load(`<div id="metadata">${value}</div>`);
  $('#metadata script, #metadata style, #metadata iframe, #metadata noscript').remove();
  const text = $('#metadata').text().replace(/\s+/g, ' ').trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).replace(/[\s，。；、,.!?！？:：]*$/, '')}…`;
}

export function feedMetadata(entry: FeedEntryLike, metadataOnly: boolean): string {
  const candidate = entry.contentSnippet || entry.summary || entry.content || entry['content:encoded'] || '';
  return cleanMetadata(candidate, metadataOnly ? 500 : 2000);
}

export function parsePublishedAt(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function isMetadataOnlySource(source: CollectableSource): boolean {
  return source.sourceType === '微信公众号' || source.skipContentScrape === true;
}

function isLocalUrl(value?: string | null): boolean {
  if (!value) return false;
  try {
    return ['localhost', '127.0.0.1', '::1'].includes(new URL(value).hostname);
  } catch {
    return false;
  }
}

export function isLocalOnlySource(source: CollectableSource): boolean {
  return source.localOnly === true || isLocalUrl(source.rssUrl) || isLocalUrl(source.listUrl);
}

export function shouldCollectSource(source: CollectableSource, isCI: boolean): boolean {
  return !(isCI && isLocalOnlySource(source));
}

export interface AiAnalysisState {
  aiScores: string | null;
  titleZh: string | null;
  summaryZh: string | null;
  category: string | null;
  subcategory: string | null;
  featuredReason: string | null;
}

const AI_SCORE_KEYS = ['relevance', 'importance', 'novelty', 'readability', 'actionability'] as const;
export type AiScoreValues = Record<(typeof AI_SCORE_KEYS)[number], number>;

function hasText(value: string | null): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

/** 只有完整、有限的五维分才能参与评分和热点计算。 */
export function parseAiScores(raw: string | null): AiScoreValues | null {
  if (!hasText(raw)) return null;
  try {
    const scores = JSON.parse(raw!) as Record<string, unknown>;
    const valid = AI_SCORE_KEYS.every((key) => {
      const value = scores[key];
      return (typeof value === 'number' || (typeof value === 'string' && value.trim() !== ''))
        && Number.isFinite(Number(value));
    });
    if (!valid) return null;
    return {
      relevance: Number(scores.relevance), importance: Number(scores.importance),
      novelty: Number(scores.novelty), readability: Number(scores.readability),
      actionability: Number(scores.actionability),
    };
  } catch {
    return null;
  }
}

/** 完整分析用于补跑判断和精选资格，不再与普通公开资格混用。 */
export function hasCompleteAiAnalysis(item: AiAnalysisState): boolean {
  return parseAiScores(item.aiScores) !== null
    && hasText(item.titleZh) && hasText(item.summaryZh) && hasText(item.category)
    && hasText(item.subcategory) && hasText(item.featuredReason);
}

/** 中文不需要全文翻译；翻译字段也不能决定是否完成过 AI 分析。 */
export function needsAiAnalysis(item: AiAnalysisState): boolean {
  return !hasCompleteAiAnalysis(item);
}

/** 普通公开只要求基本展示内容；普通源还必须有合格正文，元数据源除外。 */
export function isExportableItem(
  item: AiAnalysisState & { contentFull: string | null; contentHtml: string | null },
  metadataOnly: boolean,
): boolean {
  if (!hasText(item.titleZh) || !hasText(item.summaryZh)) return false;
  return metadataOnly || (item.contentFull || item.contentHtml || '').length >= 100;
}
