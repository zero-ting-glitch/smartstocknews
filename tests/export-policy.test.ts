import assert from 'node:assert/strict';
import test from 'node:test';
import { hasCompleteAiAnalysis, isExportableItem } from '../src/lib/pipeline/content';

const complete = {
  aiScores: JSON.stringify({ relevance: 90, importance: 85, novelty: 80, readability: 88, actionability: 82 }),
  titleZh: '中文标题',
  summaryZh: '忠实摘要',
  category: 'livestock',
  subcategory: 'pig',
  featuredReason: '推荐理由',
  contentFull: '合格正文'.repeat(30),
  contentHtml: null,
};

test('完整分析仍严格要求可解析的五维分和所有分析字段', () => {
  assert.equal(hasCompleteAiAnalysis(complete), true);

  for (const field of ['aiScores', 'titleZh', 'summaryZh', 'category', 'subcategory', 'featuredReason'] as const) {
    assert.equal(hasCompleteAiAnalysis({ ...complete, [field]: null }), false, `${field} 缺失时不应视为完整分析`);
  }

  const incompleteScores = JSON.parse(complete.aiScores) as Record<string, number>;
  delete incompleteScores.actionability;
  assert.equal(hasCompleteAiAnalysis({ ...complete, aiScores: JSON.stringify(incompleteScores) }), false);
  assert.equal(hasCompleteAiAnalysis({ ...complete, aiScores: '{broken' }), false);
});

test('普通导出不强求评分、分类和推荐理由，但这些字段仍影响完整分析判定', () => {
  const withoutReason = { ...complete, featuredReason: null };
  assert.equal(hasCompleteAiAnalysis(withoutReason), false);
  assert.equal(isExportableItem(withoutReason, false), true);

  for (const field of ['aiScores', 'category', 'subcategory', 'featuredReason'] as const) {
    assert.equal(isExportableItem({ ...complete, [field]: null }, false), true, `${field} 缺失不应阻止普通导出`);
  }
  assert.equal(isExportableItem({ ...complete, aiScores: '{}' }, false), true);
});

test('缺少非空中文标题或摘要时仍不可导出', () => {
  for (const field of ['titleZh', 'summaryZh'] as const) {
    for (const value of [null, '   ']) {
      assert.equal(isExportableItem({ ...complete, [field]: value }, false), false);
      assert.equal(isExportableItem({ ...complete, [field]: value }, true), false);
    }
  }
});

test('普通源正文不足时不导出，元数据源不受正文长度误伤', () => {
  const waiting = { ...complete, contentFull: '', contentHtml: '<p>短摘要</p>' };
  assert.equal(isExportableItem(waiting, false), false);
  assert.equal(isExportableItem(waiting, true), true);
  assert.equal(isExportableItem({ ...waiting, contentFull: '补爬后的完整正文'.repeat(20) }, false), true);
});
