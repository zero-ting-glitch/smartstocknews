import { callDeepSeek, parseJson } from '../ai/deepseek';
import type { AIScores } from './calculator';

const SCORING_PROMPT = `你是智慧农业行业编辑。根据所给标题和材料，对 relevance、importance、novelty、readability、actionability 五项打 0-100 分。
材料不足时保守评分，不得编造；营销软文和纯行情不得给高分。返回 JSON。`;

function clamp(value: unknown): number {
  const score = Number(value);
  return Number.isFinite(score) ? Math.min(100, Math.max(0, score)) : 0;
}

export async function scoreItem(title: string, summary?: string): Promise<AIScores> {
  const raw = await callDeepSeek(`标题：${title}\n\n材料：${summary || '仅有标题'}`, {
    system: SCORING_PROMPT, maxTokens: 400,
  });
  const scores = parseJson<Record<keyof AIScores, unknown>>(raw);
  return {
    relevance: clamp(scores.relevance), importance: clamp(scores.importance), novelty: clamp(scores.novelty),
    readability: clamp(scores.readability), actionability: clamp(scores.actionability),
  };
}
