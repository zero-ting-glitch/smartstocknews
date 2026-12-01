import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { PrismaClient } from '@prisma/client';
import { recordSourceEvidence } from '../src/lib/pipeline/evidence';
import { exportStaticData } from '../src/lib/export-static';

test('证据计票幂等，且公众号历史全文不会进入静态详情', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'smartstock-evidence-'));
  const database = join(directory, 'test.db').replace(/\\/g, '/');
  const url = `file:${database}`;
  execFileSync(process.execPath, [join(process.cwd(), 'node_modules', 'prisma', 'build', 'index.js'), 'db', 'push', '--schema', 'prisma/schema.prisma', '--skip-generate'], {
    cwd: process.cwd(), env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe',
  });
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    await prisma.source.create({ data: { id: 'a', name: 'A', nameZh: '甲', url: 'https://a.example', tier: 'T1', category: 'aggtech' } });
    await prisma.source.create({ data: { id: 'b', name: 'B', nameZh: '乙', url: 'https://b.example', tier: 'T2', category: 'aggtech' } });
    await prisma.item.create({ data: { id: 'event', sourceId: 'a', titleEn: 'Smart farm', url: 'https://a.example/story', species: 'general', techTags: '' } });
    const article = { url: 'https://a.example/story', title: 'Smart farm' };
    assert.deepEqual(await recordSourceEvidence(prisma, 'event', 'a', article), { count: 1, created: true });
    assert.deepEqual(await recordSourceEvidence(prisma, 'event', 'a', article), { count: 1, created: false });
    assert.deepEqual(await recordSourceEvidence(prisma, 'event', 'a', { url: 'https://a.example/another-url', title: 'Smart farm' }), { count: 1, created: false });
    assert.deepEqual(await recordSourceEvidence(prisma, 'event', 'b', { url: 'https://b.example/story', title: 'Smart farm' }), { count: 2, created: true });
    assert.deepEqual(await recordSourceEvidence(prisma, 'event', 'b', { url: 'https://b.example/story', title: 'Smart farm' }), { count: 2, created: false });
    assert.equal((await prisma.item.findUniqueOrThrow({ where: { id: 'event' } })).multiSourceCount, 2);

    await prisma.source.create({ data: { id: 'wx_dji', name: 'DJI', nameZh: '大疆农业', url: 'https://mp.weixin.qq.com', tier: 'T1', category: 'aggtech', sourceType: '微信公众号' } });
    await prisma.item.create({ data: {
      id: 'wechat', sourceId: 'wx_dji', titleEn: '农业无人机作业规范', url: 'https://mp.weixin.qq.com/s/test', species: 'field', techTags: '',
      titleZh: '农业无人机作业规范', summaryZh: '仅基于标题与摘要的导读', featuredReason: '跟踪作业规范', category: 'crop', subcategory: 'field',
      contentFull: '不应公开的历史全文', translationZh: '不应公开的历史翻译', contentHtml: '<p>不应公开的历史 HTML</p>',
      aiScores: JSON.stringify({ relevance: 90, importance: 80, novelty: 70, readability: 60, actionability: 70 }),
    } });
    await prisma.item.create({ data: {
      id: 'ordinary-no-reason', sourceId: 'a', titleEn: 'Complete analysis without featured reason', url: 'https://a.example/no-reason',
      species: 'general', techTags: '', titleZh: '缺少推荐理由的普通文章', summaryZh: '其他分析字段完整且正文合格',
      category: 'livestock', subcategory: 'pig', featuredReason: null,
      contentFull: '普通源完整正文。'.repeat(20), publishedAt: new Date('2026-11-29T12:00:00Z'),
      aiScores: JSON.stringify({ relevance: 90, importance: 90, novelty: 90, readability: 90, actionability: 90 }),
    } });
    const outputDir = join(directory, 'out');
    await exportStaticData(prisma, { outputDir, now: new Date('2026-11-30T00:00:00Z') });
    const exported = JSON.parse(readFileSync(join(outputDir, 'items.json'), 'utf-8')) as Array<{ id: string; isFeatured: boolean; isHot: boolean }>;
    assert.deepEqual(exported.map(item => item.id).sort(), ['ordinary-no-reason', 'wechat']);
    assert.equal(exported.some(item => item.id === 'event'), false, '完全未分析的文章仍不应导出');
    const ordinary = exported.find(item => item.id === 'ordinary-no-reason');
    assert.ok(ordinary);
    assert.equal(ordinary.isFeatured, false, '缺少推荐理由意味着分析不完整，不应进入精选候选');
    assert.equal(ordinary.isHot, true, '完整五维分可进入热点，不依赖推荐理由');
    const detail = JSON.parse(readFileSync(join(outputDir, 'items', 'wechat.json'), 'utf-8'));
    assert.equal(detail.contentFull, '');
    assert.equal(detail.translationZh, '');
    assert.equal(detail.contentHtml, '');
    assert.equal(detail.url, 'https://mp.weixin.qq.com/s/test');
    assert.equal(detail.summaryZh, '仅基于标题与摘要的导读');
  } finally {
    await prisma.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  }
});
