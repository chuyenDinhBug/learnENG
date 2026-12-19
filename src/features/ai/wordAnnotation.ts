import type { AiProviderConfig } from '../../domain/aiConfig';
import type { DictationSegment, LessonGloss } from '../../domain/dictation';
import { chatWithTokenFallback, CORRECTION_TIMEOUT_MS, extractJsonArray, requestParsed, UnreadableReplyError, withTimeout, type ChatFn } from './subtitleCorrection';
import { chatCompletion } from './openAIClient';

export const ANNOTATION_BATCH_SIZE = 8;
const ANNOTATION_MAX_TOKENS = 4096;
const MAX_VI_LENGTH = 48;

export const POS_CHOICES = [
  'danh từ', 'động từ', 'tính từ', 'trạng từ', 'giới từ', 'đại từ', 'liên từ',
  'hạn định từ', 'mạo từ', 'thán từ', 'số từ', 'động từ khuyết thiếu', 'trợ động từ',
] as const;

const SYSTEM_PROMPT = [
  'You annotate words in English sentences for Vietnamese learners.',
  'Input is a JSON array of {"id": number, "text": string, "words": string[]}.',
  'For every word listed in "words", give its part of speech and a SHORT Vietnamese meaning (at most 4 words) as used in THAT sentence, not the most common meaning.',
  `Part of speech must be exactly one of: ${POS_CHOICES.join(', ')}.`,
  'Reply with ONLY a JSON array: [{"id": number, "words": [{"w": string, "pos": string, "vi": string}]}]. No markdown, no commentary.',
].join(' ');

export const wordTokens = (text: string): string[] =>
  [...new Set((text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) ?? []).map((word) => word.toLowerCase()))];

export function parseAnnotations(reply: string, batch: Array<{ id: string; words: string[] }>): Record<string, Record<string, LessonGloss>> {
  const items = extractJsonArray(reply);
  if (!items) throw new UnreadableReplyError('AI trả về định dạng không đọc được. Thử lại hoặc đổi model.');
  const result: Record<string, Record<string, LessonGloss>> = {};
  for (const item of items) {
    const { id, words } = (item ?? {}) as { id?: unknown; words?: unknown };
    if (typeof id !== 'number' || !Array.isArray(words)) continue;
    const target = batch[id];
    if (!target) continue;
    const allowed = new Set(target.words);
    for (const entry of words) {
      const { w, pos, vi } = (entry ?? {}) as { w?: unknown; pos?: unknown; vi?: unknown };
      if (typeof w !== 'string' || typeof vi !== 'string') continue;
      const word = w.toLowerCase().trim();
      const meaning = vi.replace(/\s+/g, ' ').trim();
      if (!allowed.has(word) || !meaning || meaning.length > MAX_VI_LENGTH) continue;
      const label = typeof pos === 'string' && (POS_CHOICES as readonly string[]).includes(pos.trim().toLowerCase()) ? pos.trim().toLowerCase() : '';
      (result[target.id] ??= {})[word] = { pos: label, vi: meaning };
    }
  }
  return result;
}

export async function annotateLesson(
  config: AiProviderConfig,
  segments: DictationSegment[],
  options: {
    /** Words the library already explains (real Vietnamese meaning) are skipped to save tokens. */
    needsGloss: (word: string) => Promise<boolean>;
    signal?: AbortSignal;
    onProgress?: (done: number, total: number) => void;
    chat?: ChatFn;
    batchSize?: number;
    timeoutMs?: number;
  },
): Promise<Record<string, Record<string, LessonGloss>>> {
  const chat = options.chat ?? chatCompletion;
  const size = options.batchSize ?? ANNOTATION_BATCH_SIZE;
  const verdicts = new Map<string, boolean>();
  const work: Array<Array<{ id: string; text: string; words: string[] }>> = [];
  for (let start = 0; start < segments.length; start += size) {
    const batch: Array<{ id: string; text: string; words: string[] }> = [];
    for (const segment of segments.slice(start, start + size)) {
      const words: string[] = [];
      for (const word of wordTokens(segment.text)) {
        if (!verdicts.has(word)) verdicts.set(word, await options.needsGloss(word));
        if (verdicts.get(word)) words.push(word);
      }
      if (words.length) batch.push({ id: segment.id, text: segment.text, words });
    }
    if (batch.length) work.push(batch);
  }
  const glosses: Record<string, Record<string, LessonGloss>> = {};
  options.onProgress?.(0, work.length);
  for (const [position, batch] of work.entries()) {
    const payload = JSON.stringify(batch.map((item, index) => ({ id: index, text: item.text, words: item.words })));
    const parsed = await requestParsed(() => withTimeout(options.signal, options.timeoutMs ?? CORRECTION_TIMEOUT_MS, (signal) => chatWithTokenFallback(
      chat,
      config,
      [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: payload }],
      { temperature: 0.1, maxTokens: Math.max(config.maxTokens, ANNOTATION_MAX_TOKENS), signal, reasoningEffort: 'low' },
    )), (reply) => parseAnnotations(reply, batch));
    Object.assign(glosses, parsed);
    options.onProgress?.(position + 1, work.length);
  }
  return glosses;
}
