interface ChatOptions {
  maxTokens?: number;
  temperature?: number;
  json?: boolean;
  timeoutMs?: number;
  retries?: number;
  system?: string;
  thinking?: boolean;
}

/** 小共享客户端：显式模型配置、HTTP 错误、超时、有限重试和 JSON mode。 */
export async function callDeepSeek(prompt: string, options: ChatOptions = {}): Promise<string> {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) throw new Error('DEEPSEEK_API_KEY not set');
  const baseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/$/, '');
  const retries = options.retries ?? 1;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: process.env.DEEPSEEK_MODEL || 'deepseek-flash',
          thinking: { type: options.thinking === true ? 'enabled' : 'disabled' },
          messages: [
            ...(options.system ? [{ role: 'system', content: options.system }] : []),
            { role: 'user', content: prompt },
          ],
          temperature: options.temperature ?? 0.2,
          max_tokens: options.maxTokens ?? 4000,
          ...(options.json === false ? {} : { response_format: { type: 'json_object' } }),
        }),
        signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
      });
      if (!response.ok) {
        const body = await response.text();
        const error = new Error(`DeepSeek HTTP ${response.status}: ${body.slice(0, 300)}`);
        if (response.status < 500 && response.status !== 429) {
          (error as Error & { retryable?: boolean }).retryable = false;
          throw error;
        }
        (error as Error & { retryable?: boolean }).retryable = true;
        throw error;
      }
      const payload = await response.json() as { choices?: Array<{ message?: { content?: string } }> };
      const content = payload.choices?.[0]?.message?.content?.trim();
      if (!content) throw new Error('DeepSeek returned empty content');
      return content;
    } catch (error) {
      const retryable = (error as Error & { retryable?: boolean }).retryable;
      if (attempt >= retries || retryable === false) throw error;
      await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw new Error('DeepSeek request failed');
}

export function parseJson<T>(raw: string): T {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  return JSON.parse(cleaned) as T;
}
