import type { AiProviderConfig } from '../../domain/aiConfig';
import type { DictationSegment } from '../../domain/dictation';
import type { TranslationCue } from '../../domain/subtitleTranslation';
import { chatCompletion } from './openAIClient';
import {
  chatWithTokenFallback,
  CORRECTION_TIMEOUT_MS,
  extractJsonArray,
  requestParsed,
  UnreadableReplyError,
  withTimeout,
  type ChatFn,
} from './subtitleCorrection';

export const TRANSLATION_BATCH_SIZE = 15;
const TRANSLATION_MAX_TOKENS = 4096;

const SYSTEM_PROMPT = [
  'You translate English subtitles into natural Vietnamese for people learning English.',
  'Translate the meaning of each line faithfully and idiomatically; do not summarise, merge, split or skip lines.',
  'Keep proper nouns as they are. Use the neighbouring lines only to resolve pronouns and ambiguity.',
  'Input is a JSON array of {"id": number, "text": string}. Reply with ONLY a JSON array of {"id": number, "vi": string}. No markdown, no commentary.',
].join(' ');

export function parseTranslations(reply: string, batch: DictationSegment[]): TranslationCue[] {
  const items = extractJsonArray(reply);
  if (!items) throw new UnreadableReplyError('AI trả về định dạng không đọc được. Thử lại hoặc đổi model.');
  const cues = new Map<number, TranslationCue>();
  for (const item of items) {
    const { id, vi } = (item ?? {}) as { id?: unknown; vi?: unknown };
    if (typeof id !== 'number' || typeof vi !== 'string' || cues.has(id)) continue;
    const segment = batch[id];
    const text = vi.replace(/\s+/g, ' ').trim();
    if (!segment || !text) continue;
    cues.set(id, { segmentId: segment.id, startSeconds: segment.startSeconds, endSeconds: segment.endSeconds, text });
  }
  return [...cues.entries()].sort(([a], [b]) => a - b).map(([, cue]) => cue);
}

export async function translateSegments(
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
): Promise<TranslationCue[]> {
  const chat = options.chat ?? chatCompletion;
  const size = options.batchSize ?? TRANSLATION_BATCH_SIZE;
  const batches: DictationSegment[][] = [];
  for (let index = 0; index < segments.length; index += size) batches.push(segments.slice(index, index + size));
  const cues: TranslationCue[] = [];
  options.onProgress?.(0, batches.length);
  for (const [position, batch] of batches.entries()) {
    const context = options.title ? `Video title: ${options.title}\n` : '';
    const payload = JSON.stringify(batch.map((segment, index) => ({ id: index, text: segment.text })));
    const batchCues = await requestParsed(
      () => withTimeout(options.signal, options.timeoutMs ?? CORRECTION_TIMEOUT_MS, (signal) => chatWithTokenFallback(
        chat,
        config,
        [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: `${context}${payload}` }],
        { temperature: 0.2, maxTokens: Math.max(config.maxTokens, TRANSLATION_MAX_TOKENS), signal, reasoningEffort: 'low' },
      )),
      (reply) => parseTranslations(reply, batch),
    );
    cues.push(...batchCues);
    options.onProgress?.(position + 1, batches.length);
  }
  return cues;
}
