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

/** 中文不需要全文翻译；翻译字段也不能决定是否完成过 AI 分析。 */
export function needsAiAnalysis(item: {
  aiScores: string | null;
  titleZh: string | null;
  summaryZh: string | null;
  category: string | null;
  subcategory: string | null;
  featuredReason: string | null;
}): boolean {
  return !item.aiScores || !item.titleZh || !item.summaryZh || !item.category || !item.subcategory || !item.featuredReason;
}
