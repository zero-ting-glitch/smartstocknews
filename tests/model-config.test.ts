import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { callDeepSeek } from '../src/lib/ai/deepseek';

test('共享客户端默认使用 flash 并关闭思考，可通过选项覆盖', async () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = {
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
    DEEPSEEK_BASE_URL: process.env.DEEPSEEK_BASE_URL,
    DEEPSEEK_MODEL: process.env.DEEPSEEK_MODEL,
  };
  const bodies: Array<Record<string, unknown>> = [];

  try {
    process.env.DEEPSEEK_API_KEY = 'test-key';
    process.env.DEEPSEEK_BASE_URL = 'https://api.example.test';
    delete process.env.DEEPSEEK_MODEL;
    globalThis.fetch = async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    assert.equal(await callDeepSeek('test', { retries: 0 }), '{"ok":true}');
    assert.equal(bodies[0].model, 'deepseek-flash');
    assert.deepEqual(bodies[0].thinking, { type: 'disabled' });
    assert.equal(bodies[0].temperature, 0.2);
    assert.equal(bodies[0].max_tokens, 4000);
    assert.deepEqual(bodies[0].response_format, { type: 'json_object' });

    process.env.DEEPSEEK_MODEL = 'deepseek-v4-pro';
    await callDeepSeek('test', { retries: 0, thinking: true, json: false });
    assert.equal(bodies[1].model, 'deepseek-v4-pro');
    assert.deepEqual(bodies[1].thinking, { type: 'enabled' });
    assert.equal('response_format' in bodies[1], false);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [name, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('维护脚本、环境示例和 CI 均显式固定新模型配置', () => {
  for (const file of ['scripts/fix-articles.ts', 'scripts/cleanup-irrelevant.ts']) {
    const source = readFileSync(file, 'utf8');
    assert.match(source, /model: process\.env\.DEEPSEEK_MODEL \|\| 'deepseek-flash'/);
    assert.match(source, /thinking: \{ type: 'disabled' \}/);
    assert.doesNotMatch(source, /deepseek-chat/);
  }

  const sharedClient = readFileSync('src/lib/ai/deepseek.ts', 'utf8');
  assert.doesNotMatch(sharedClient, /deepseek-chat|\busage\b/);
  assert.match(readFileSync('.env.example', 'utf8'), /^DEEPSEEK_MODEL=deepseek-flash$/m);
  assert.match(readFileSync('.github/workflows/collect.yml', 'utf8'), /^\s+DEEPSEEK_MODEL: deepseek-flash$/m);
});
