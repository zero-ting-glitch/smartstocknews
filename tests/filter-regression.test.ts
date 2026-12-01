import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchKeyword } from '../src/lib/pipeline/keyword-match';

test('CJK keywords match by substring instead of word boundaries', () => {
  assert.equal(matchKeyword('发展智慧农业，提升种植效率', '智慧农业'), true);
  assert.equal(matchKeyword('人工智能赋能农业', '人工智能'), true);
  assert.equal(matchKeyword('农产品价格波动', '价格'), true);
  assert.equal(matchKeyword('农产品价值波动', '价格'), false);
});

test('short ASCII keywords use word boundaries', () => {
  assert.equal(matchKeyword('daily market report', 'AI'), false);
  assert.equal(matchKeyword('AI improves crop monitoring', 'ai'), true);
  assert.equal(matchKeyword('an AI-driven system', 'AI'), true);
  assert.equal(matchKeyword('daily AI report', 'ai'), true);
});

test('longer keywords and non-ASCII non-CJK keywords use substring matching', () => {
  assert.equal(matchKeyword('agronomic research', 'agronom'), true);
  assert.equal(matchKeyword('cafés and farming', 'café'), true);
});

test('regular expression metacharacters are matched literally', () => {
  assert.equal(matchKeyword('version a.b released', ' A.B '), true);
  assert.equal(matchKeyword('version axb released', 'a.b'), false);
});

test('empty keywords never match', () => {
  assert.equal(matchKeyword('智慧农业 AI', ''), false);
  assert.equal(matchKeyword('智慧农业 AI', '   '), false);
});

test('keyword and text matching is case-insensitive and trims keywords', () => {
  assert.equal(matchKeyword('ARTIFICIAL INTELLIGENCE', ' artificial intelligence '), true);
  assert.equal(matchKeyword('Precision Agriculture', 'PRECISION AGRICULTURE'), true);
});

test('ambiguous keywords retain boundary and negative-context semantics', () => {
  const ambiguous = {
    layer: [/management.{0,15}layer/i],
    traceability: [/traceability.{0,20}(page|platform)/i],
  };

  assert.equal(matchKeyword('a productive layer of hens', 'layer', ambiguous), true);
  assert.equal(matchKeyword('the management layer', 'layer', ambiguous), false);
  assert.equal(matchKeyword('traceability for crops', 'traceability', ambiguous), true);
  assert.equal(matchKeyword('visit the traceability platform', 'traceability', ambiguous), false);
});
