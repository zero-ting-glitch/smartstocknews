import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanMetadata, feedMetadata, isLocalOnlySource, needsAiAnalysis, shouldCollectSource } from '../src/lib/pipeline/content';
import { calculateQualityScore, getHeatScore, isHot, selectFeaturedIds } from '../src/lib/processor/calculator';

const fullScores = { relevance: 90, importance: 90, novelty: 90, readability: 90, actionability: 90 };

test('公众号 RSS 即使带全文，也只保留纯文本短摘要', () => {
  const html = `<p>智慧牧场&nbsp;使用传感器。</p><script>alert(1)</script><p>${'正文'.repeat(400)}</p>`;
  const result = feedMetadata({ content: html }, true);
  assert.ok(result.includes('智慧牧场 使用传感器。'));
  assert.ok(!result.includes('<p>'));
  assert.ok(!result.includes('alert'));
  assert.ok(result.length <= 501);
});

test('普通 RSS 摘要清理 HTML，空内容保持为空', () => {
  assert.equal(cleanMetadata('<p>Hello <strong>farm</strong></p>'), 'Hello farm');
  assert.equal(cleanMetadata(undefined), '');
});

test('CI 跳过 localhost 和显式 localOnly，公网源不受影响', () => {
  const local = { rssUrl: 'http://localhost:5000/api/rss/example' };
  assert.equal(isLocalOnlySource(local), true);
  assert.equal(shouldCollectSource(local, true), false);
  assert.equal(shouldCollectSource(local, false), true);
  assert.equal(shouldCollectSource({ localOnly: true, rssUrl: 'https://example.com/feed' }, true), false);
  assert.equal(shouldCollectSource({ rssUrl: 'https://example.com/feed' }, true), true);
});

test('完整中文 AI 分析没有 translationZh 也不会重新入队', () => {
  const complete = { aiScores: JSON.stringify(fullScores), titleZh: '中文标题', summaryZh: '摘要', category: 'livestock', subcategory: 'pig', featuredReason: '理由' };
  assert.equal(needsAiAnalysis(complete), false);
  assert.equal(needsAiAnalysis({ ...complete, summaryZh: null }), true);
  assert.equal(needsAiAnalysis({ ...complete, aiScores: '{}' }), true);
  assert.equal(needsAiAnalysis({ ...complete, aiScores: '{broken' }), true);
});

test('质量分同标尺且不超过 100，T2 优质内容可以进入精选', () => {
  const t2 = calculateQualityScore(fullScores, 'T2', 1);
  const t1 = calculateQualityScore(fullScores, 'T1', 5);
  assert.equal(t2, 90);
  assert.equal(t1, 100);
  const items = [
    { id: 't2-good', qualityScore: 90, source: { tier: 'T2' } },
    { id: 't2-low', qualityScore: 40, source: { tier: 'T2' } },
  ];
  assert.deepEqual([...selectFeaturedIds(items)], ['t2-good']);
});

test('热点只在 48 小时内，随时间衰减且重复次数不产生热度', () => {
  const now = new Date('2026-11-30T00:00:00Z');
  const recent = '2026-11-29T12:00:00Z';
  const old = '2026-11-27T11:59:59Z';
  assert.equal(isHot(90, 1, recent, now), true);
  assert.equal(isHot(90, 1, old, now), false);
  assert.ok(getHeatScore(80, 4, recent, now) > getHeatScore(80, 1, recent, now));
  assert.ok(getHeatScore(90, 1, recent, now) > getHeatScore(90, 1, '2026-11-28T12:00:00Z', now));
  assert.equal(getHeatScore(100, 999, old, now), 0);
});
