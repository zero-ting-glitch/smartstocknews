import { callDeepSeek, parseJson } from '../ai/deepseek';
import { cleanMetadata } from '../pipeline/content';

export interface TranslationResult {
  titleZh: string;
  summaryZh: string;
}

export async function translateItem(titleEn: string, contentHtml?: string): Promise<TranslationResult> {
  const summary = cleanMetadata(contentHtml, 1000);
  const raw = await callDeepSeek(`标题：${titleEn}\n\n材料：${summary || '仅有标题'}`, {
    system: '你是农业科技翻译。翻译标题并基于材料生成不超过150字的中文摘要，不得补充材料外事实。返回 JSON：{"titleZh":"","summaryZh":""}',
    maxTokens: 700,
  });
  const result = parseJson<TranslationResult>(raw);
  if (!result.titleZh || !result.summaryZh) throw new Error('翻译结果缺少 titleZh 或 summaryZh');
  return result;
}
