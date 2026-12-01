import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyItem } from '../src/lib/pipeline/classify';
import { selectFeaturedIds } from '../src/lib/processor/calculator';
import {
  AGG_FILTER,
  DOMAIN_FILTERS,
  channelDef,
  domainOfChannel,
  domainOfItem,
  isKnownChannel,
  matchesFilter,
  normalizeChannel,
  normalizeSpecies,
} from '../src/lib/taxonomy';

test('旧 subcategory 键映射到 v2 频道键', () => {
  assert.equal(normalizeChannel('pig'), 'swine-poultry');
  assert.equal(normalizeChannel('poultry'), 'swine-poultry');
  assert.equal(normalizeChannel('cattle'), 'cattle-sheep');
  assert.equal(normalizeChannel('sheep'), 'cattle-sheep');
  assert.equal(normalizeChannel('field'), 'field');
  assert.equal(normalizeChannel('aquaculture'), 'aquaculture');
  assert.equal(normalizeChannel(''), 'general');
  assert.equal(normalizeChannel(null), 'general');
});

test('isKnownChannel 能区分「AI 判为综合」与「AI 给了看不懂的值」', () => {
  assert.equal(isKnownChannel('general'), true);
  assert.equal(isKnownChannel('pig'), true);
  assert.equal(isKnownChannel('dog-cat'), true);
  assert.equal(isKnownChannel('unknown-channel'), false);
  assert.equal(isKnownChannel(undefined), false);
});

test('物种标签越界时收敛到该频道允许值', () => {
  // 牛羊频道返回 dog 属于 AI 越界，回落到该频道第一个允许物种
  assert.equal(normalizeSpecies('dog', 'cattle-sheep'), 'cattle');
  assert.equal(normalizeSpecies('aqua-marine', 'aquaculture'), 'aqua-marine');
  assert.equal(normalizeSpecies('reptile,bird', 'exotic'), 'reptile,bird');
  assert.equal(normalizeSpecies('reptile,bird,fish', 'exotic'), 'reptile,bird');
  assert.equal(normalizeSpecies(null, 'dog-cat'), 'dog');
});

test('域由频道推导，不依赖 AI', () => {
  assert.equal(domainOfChannel('dog-cat'), 'companion');
  assert.equal(domainOfChannel('aquatics'), 'companion');
  assert.equal(domainOfChannel('swine-poultry'), 'livestock');
  assert.equal(domainOfChannel('aquaculture'), 'livestock');
  assert.equal(domainOfChannel('field'), 'crop');
  assert.equal(domainOfChannel('general'), 'aggtech');
});

test('classifyItem 优先级：AI 频道 > 信源默认 > 关键词', () => {
  assert.equal(classifyItem({}, {}, 'dog-cat').subcategory, 'dog-cat');
  // AI 给了看不懂的值，退回信源默认
  assert.equal(classifyItem({}, { defaultSubcategory: 'aquaculture' }, 'nonsense').subcategory, 'aquaculture');
  // 水产必须先于大田判断，「fish farm」含 farm
  assert.equal(classifyItem({ titleEn: 'New sensor for shrimp farm ponds' }, null).subcategory, 'aquaculture');
  assert.equal(classifyItem({ titleEn: 'Autonomous tractor for corn fields' }, null).subcategory, 'field');
  assert.equal(classifyItem({ titleEn: '完全无关的内容' }, null).subcategory, 'general');
});

test('精选按域分组，伴侣动物不挤占畜牧业名额', () => {
  const items = [
    ...Array.from({ length: 12 }, (_, i) => ({ id: `a${i}`, qualityScore: 70 + i, category: 'livestock', source: { tier: 'T1.5' } })),
    ...Array.from({ length: 12 }, (_, i) => ({ id: `b${i}`, qualityScore: 78 + i, category: 'companion', source: { tier: 'T1.5' } })),
  ];
  const featured = selectFeaturedIds(items);
  assert.ok([...featured].some((id) => id.startsWith('a')), '畜牧业应有精选');
  assert.ok([...featured].some((id) => id.startsWith('b')), '伴侣动物应有自己的精选名额');
});

test('小样本组退回绝对阈值，不按百分位放水', () => {
  // 4 篇全部 76 分：旧逻辑会取前 30% 选 1 篇，新逻辑要求 >= 80
  const items = Array.from({ length: 4 }, (_, i) => ({
    id: `c${i}`, qualityScore: 76, category: 'companion', source: { tier: 'T1' },
  }));
  assert.equal(selectFeaturedIds(items).size, 0);
});

test('domainOfItem：优先按 subcategory 推域，旧键也能归位', () => {
  assert.equal(domainOfItem({ subcategory: 'pig' }), 'livestock');
  assert.equal(domainOfItem({ subcategory: 'sheep' }), 'livestock');
  assert.equal(domainOfItem({ subcategory: 'cattle-sheep' }), 'livestock');
  assert.equal(domainOfItem({ subcategory: 'aquaculture' }), 'livestock');
  assert.equal(domainOfItem({ subcategory: 'field' }), 'crop');
  assert.equal(domainOfItem({ subcategory: 'dog-cat' }), 'companion');
  assert.equal(domainOfItem({ subcategory: 'exotic' }), 'companion');
  assert.equal(domainOfItem({ subcategory: 'general' }), 'aggtech');
  // subcategory 缺失或不可识别时退回 category
  assert.equal(domainOfItem({ subcategory: null, category: 'companion' }), 'companion');
  assert.equal(domainOfItem({}), 'aggtech');
});

test('精选大类 chip 按域匹配，同一域内的频道都算命中', () => {
  const livestock = DOMAIN_FILTERS.find((filter) => filter.key === 'domain:livestock')!;
  const companion = DOMAIN_FILTERS.find((filter) => filter.key === 'domain:companion')!;
  assert.equal(matchesFilter({ subcategory: 'pig' }, livestock), true);
  assert.equal(matchesFilter({ subcategory: 'aquaculture' }, livestock), true);
  assert.equal(matchesFilter({ subcategory: 'dog-cat' }, livestock), false);
  assert.equal(matchesFilter({ subcategory: 'exotic' }, companion), true);
  assert.equal(matchesFilter({ subcategory: 'field' }, companion), false);
});

test('频道内二级筛选按物种，逗号分隔的多物种也能命中', () => {
  const marine = channelDef('aquaculture').filters!.find((filter) => filter.key === 'marine')!;
  assert.equal(matchesFilter({ subcategory: 'aquaculture', species: 'aqua-marine' }, marine), true);
  assert.equal(matchesFilter({ subcategory: 'aquaculture', species: 'aqua-freshwater' }, marine), false);
  assert.equal(matchesFilter({ subcategory: 'aquaculture', species: 'aqua-freshwater,aqua-marine' }, marine), true);
});

test('大类 chips 互斥且不遗漏：全部 = 各 tab 并集', () => {
  const items = [
    'pig', 'cattle-sheep', 'aquaculture', 'field', 'fruit', 'horticulture',
    'dog-cat', 'aquatics', 'exotic', 'general',
  ].map((subcategory, index) => ({ id: `x${index}`, subcategory }));

  const chips = [...DOMAIN_FILTERS, AGG_FILTER];
  const covered = new Set<string>();
  for (const chip of chips) {
    for (const item of items.filter((entry) => matchesFilter(entry, chip))) {
      assert.equal(covered.has(item.id), false, `${item.subcategory} 被两个大类同时命中`);
      covered.add(item.id);
    }
  }
  // 少一个大类（例如没把「综合」加进来）就会有条目只在「全部」里可见
  assert.equal(covered.size, items.length);
});
