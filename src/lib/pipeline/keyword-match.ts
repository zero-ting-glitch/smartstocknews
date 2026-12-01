export type AmbiguousKeywords = Readonly<Record<string, readonly RegExp[]>>;

const CJK_PATTERN = /[一-鿿㐀-䶿]/;
const ASCII_PATTERN = /^[\x00-\x7F]+$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function testPattern(pattern: RegExp, text: string): boolean {
  // Clone stateful regexes so matching never mutates their lastIndex.
  return new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, '')).test(text);
}

/**
 * Matches a normalized keyword without relying on JavaScript word boundaries for CJK.
 * Ambiguous keywords keep word-boundary matching and reject their negative contexts.
 */
export function matchKeyword(
  text: string,
  keyword: string,
  ambiguousKeywords: AmbiguousKeywords = {},
): boolean {
  const normalizedKeyword = keyword.trim().toLowerCase();
  if (!normalizedKeyword) return false;

  const normalizedText = text.toLowerCase();
  const negativePatterns = ambiguousKeywords[normalizedKeyword];
  const useWordBoundary = !CJK_PATTERN.test(normalizedKeyword) && (
    negativePatterns !== undefined
    || (ASCII_PATTERN.test(normalizedKeyword) && normalizedKeyword.length <= 5)
  );

  const matched = useWordBoundary
    ? new RegExp(`\\b${escapeRegExp(normalizedKeyword)}\\b`).test(normalizedText)
    : normalizedText.includes(normalizedKeyword);

  if (!matched) return false;
  return !(negativePatterns || []).some((pattern) => testPattern(pattern, normalizedText));
}
