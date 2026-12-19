import type { AiProviderConfig } from '../../domain/aiConfig';
import type { DictationSegment } from '../../domain/dictation';
import { chatCompletion, type ChatMessage, type ChatOptions } from './openAIClient';

export type SubtitleFix = { id: string; original: string; corrected: string; cosmetic: boolean };
export type DiffToken = { text: string; kind: 'same' | 'del' | 'ins' };
export type ChatFn = (config: AiProviderConfig, messages: ChatMessage[], options?: ChatOptions) => Promise<string>;

export const CORRECTION_BATCH_SIZE = 20;
export const CORRECTION_TIMEOUT_MS = 60_000;
// Reasoning-capable free models can spend hundreds of tokens thinking before they answer.
const CORRECTION_MAX_TOKENS = 4096;

const SYSTEM_PROMPT = [
  'You fix transcription errors in English subtitles (often YouTube auto-captions) used for dictation practice.',
  'Fix ONLY: misheard words and homophones, wrong or missing proper nouns, broken contractions, missing sentence punctuation and capitalization, and obvious duplicated words.',
  'Never paraphrase, translate, summarise, merge, split or reorder lines. Keep each line close to its original length and wording.',
  'If a line is already correct, return it unchanged.',
  'Input is a JSON array of {"id": number, "text": string}. Reply with ONLY a JSON array of the same objects with corrected "text". No markdown, no commentary.',
].join(' ');

const normalise = (text: string) => text.replace(/\s+/g, ' ').trim();

function balancedEnd(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (char === '\\') index += 1;
      else if (char === '"') inString = false;
    } else if (char === '"') inString = true;
    else if (char === '[') depth += 1;
    else if (char === ']' && (depth -= 1) === 0) return index;
  }
  return -1;
}

// Models sometimes wrap the answer in prose ("Here you go: [...]") or mention a "[note]" first, so try every balanced
// '[...]' span and keep the first one that parses to an array of objects.
export function extractJsonArray(reply: string): unknown[] | null {
  const text = reply.replace(/```(?:json)?/gi, '');
  let fallback: unknown[] | null = null;
  for (let start = text.indexOf('['); start >= 0; start = text.indexOf('[', start + 1)) {
    const end = balancedEnd(text, start);
    if (end < 0) continue;
    try {
      const parsed = JSON.parse(text.slice(start, end + 1)) as unknown;
      if (!Array.isArray(parsed)) continue;
      if (parsed.some((item) => item && typeof item === 'object')) return parsed;
      fallback ??= parsed;
    } catch { /* not JSON, try the next bracket */ }
  }
  return fallback;
}

// Words compared without case or punctuation, but apostrophes stay: "its" -> "it's" is a real fix.
const comparable = (text: string) => normalise(text).toLowerCase().replace(/[^\p{L}\p{N}\s']/gu, '').replace(/\s+/g, ' ').trim();

// Case-only or punctuation-only edits do not change what the learner has to hear, so they are offered but not pre-selected.
export function isCosmeticChange(original: string, corrected: string): boolean {
  return comparable(original) === comparable(corrected);
}

// Word-level diff (LCS) so a reviewer sees exactly which words changed instead of two whole lines.
export function wordDiff(original: string, corrected: string): DiffToken[] {
  const a = original.split(/\s+/).filter(Boolean);
  const b = corrected.split(/\s+/).filter(Boolean);
  const key = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}']/gu, '');
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i][j] = key(a[i]) === key(b[j]) ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const tokens: DiffToken[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (key(a[i]) === key(b[j])) {
      // Same word, but show the corrected spelling/case when it differs (e.g. "i" -> "I").
      tokens.push(a[i] === b[j] ? { text: b[j], kind: 'same' } : { text: a[i], kind: 'del' }, ...(a[i] === b[j] ? [] : [{ text: b[j], kind: 'ins' as const }]));
      i += 1; j += 1;
    } else if (table[i + 1][j] >= table[i][j + 1]) { tokens.push({ text: a[i], kind: 'del' }); i += 1; }
    else { tokens.push({ text: b[j], kind: 'ins' }); j += 1; }
  }
  for (; i < a.length; i += 1) tokens.push({ text: a[i], kind: 'del' });
  for (; j < b.length; j += 1) tokens.push({ text: b[j], kind: 'ins' });
  return tokens;
}

// A fix that rewrites most of a line is a paraphrase, not a transcription repair: drop it.
function isPlausibleFix(original: string, corrected: string): boolean {
  if (!corrected) return false;
  const ratio = corrected.length / Math.max(1, original.length);
  return ratio >= 0.5 && ratio <= 1.6;
}

export function parseCorrections(reply: string, batch: DictationSegment[]): SubtitleFix[] {
  const items = extractJsonArray(reply);
  if (!items) throw new UnreadableReplyError('AI trả về định dạng không đọc được. Thử lại hoặc đổi model.');
  const byIndex = new Map(batch.map((segment, index) => [index, segment]));
  const fixes: SubtitleFix[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const { id, text } = (item ?? {}) as { id?: unknown; text?: unknown };
    if (typeof id !== 'number' || typeof text !== 'string') continue;
    const segment = byIndex.get(id);
    if (!segment || seen.has(segment.id)) continue;
    const corrected = normalise(text);
    const original = normalise(segment.text);
    if (corrected === original || !isPlausibleFix(original, corrected)) continue;
    seen.add(segment.id);
    fixes.push({ id: segment.id, original: segment.text, corrected, cosmetic: isCosmeticChange(original, corrected) });
  }
  return fixes;
}

// Free routed models occasionally stall for a minute or more; fail with a clear message instead of spinning forever.
const TOKEN_LIMIT_ERROR = /max[_\s-]?tokens|maximum.*tokens|token limit|too many tokens|context length|output limit/i;

// Asking for a generous output budget keeps reasoning models from being cut off, but a provider with a lower cap rejects
// it. Retry once with the user's own configured limit when the error is about tokens.
export async function chatWithTokenFallback(
  chat: ChatFn,
  config: AiProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions & { maxTokens: number },
): Promise<string> {
  try {
    return await chat(config, messages, options);
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : '';
    if (options.maxTokens > config.maxTokens && TOKEN_LIMIT_ERROR.test(message) && !options.signal?.aborted) {
      return chat(config, messages, { ...options, maxTokens: config.maxTokens });
    }
    throw reason;
  }
}

export class UnreadableReplyError extends Error {}

// The free router may hand a request to a different model each time; one of them sometimes ignores the JSON-only
// instruction. A single retry fixes most of those without bothering the user.
export async function requestParsed<T>(call: () => Promise<string>, parse: (reply: string) => T): Promise<T> {
  try {
    return parse(await call());
  } catch (reason) {
    if (!(reason instanceof UnreadableReplyError)) throw reason;
    return parse(await call());
  }
}

export async function withTimeout<T>(outer: AbortSignal | undefined, ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timedOut = false;
  const onOuterAbort = () => controller.abort();
  outer?.addEventListener('abort', onOuterAbort);
  if (outer?.aborted) controller.abort();
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, ms);
  try {
    return await run(controller.signal);
  } catch (reason) {
    if (timedOut) throw new Error(`AI phản hồi quá lâu (hơn ${Math.round(ms / 1000)} giây). Thử lại hoặc đổi model trong Cài đặt.`);
    throw reason;
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener('abort', onOuterAbort);
  }
}

export async function correctSubtitles(
  config: AiProviderConfig,
  segments: DictationSegment[],
  options: {
    title?: string;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
    chat?: ChatFn;
    batchSize?: number;
    timeoutMs?: number;
  } = {},
): Promise<SubtitleFix[]> {
  const chat = options.chat ?? chatCompletion;
  const size = options.batchSize ?? CORRECTION_BATCH_SIZE;
  const batches: DictationSegment[][] = [];
  for (let index = 0; index < segments.length; index += size) batches.push(segments.slice(index, index + size));
  const fixes: SubtitleFix[] = [];
  options.onProgress?.(0, batches.length);
  for (const [position, batch] of batches.entries()) {
    const payload = JSON.stringify(batch.map((segment, index) => ({ id: index, text: segment.text })));
    const context = options.title ? `Video title: ${options.title}\n` : '';
    const batchFixes = await requestParsed(() => withTimeout(options.signal, options.timeoutMs ?? CORRECTION_TIMEOUT_MS, (signal) => chatWithTokenFallback(
      chat,
      config,
      [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `${context}${payload}` },
      ],
      { temperature: 0.1, maxTokens: Math.max(config.maxTokens, CORRECTION_MAX_TOKENS), signal, reasoningEffort: 'low' },
    )), (reply) => parseCorrections(reply, batch));
    fixes.push(...batchFixes);
    options.onProgress?.(position + 1, batches.length);
  }
  return fixes;
}
