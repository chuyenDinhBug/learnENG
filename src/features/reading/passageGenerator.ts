import { jsonrepair } from 'jsonrepair';
import type { AiProviderConfig } from '../../domain/aiConfig';
import type { PassageLevel, ReadingPassage } from '../../domain/readingPassages';
import { chatCompletion, type ChatMessage, type ChatOptions } from '../ai/openAIClient';

export type PassageLength = 'short' | 'medium' | 'long';

type ChatFn = (config: AiProviderConfig, messages: ChatMessage[], options?: ChatOptions) => Promise<string>;

const LENGTH_WORDS: Record<PassageLength, string> = {
  short: '80-100',
  medium: '120-160',
  long: '180-230',
};

const SYSTEM_PROMPT = [
  'You write natural, engaging English reading passages for Vietnamese learners with accurate Vietnamese translations.',
  'Reply with ONLY a single JSON object (no markdown commentary):',
  '{"title":"English title","titleVi":"Vietnamese title","en":"English paragraph(s)","vi":"Natural Vietnamese translation"}.',
].join(' ');

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const stripped = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  const start = stripped.indexOf('{');
  const end = stripped.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  const slice = stripped.slice(start, end + 1);
  try {
    const parsed = JSON.parse(slice) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    try {
      const repaired = JSON.parse(jsonrepair(slice)) as unknown;
      return repaired && typeof repaired === 'object' && !Array.isArray(repaired)
        ? (repaired as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
}

export function parseGeneratedPassage(
  raw: string,
  meta: { level: PassageLevel; topic: string },
): ReadingPassage | null {
  const obj = extractJsonObject(raw);
  if (!obj) return null;
  const title = typeof obj.title === 'string' ? obj.title.trim() : '';
  const titleVi = typeof obj.titleVi === 'string' ? obj.titleVi.trim() : title;
  const en = typeof obj.en === 'string' ? obj.en.trim() : '';
  const vi = typeof obj.vi === 'string' ? obj.vi.trim() : '';
  if (!title || !en || !vi) return null;
  const now = Date.now();
  return {
    id: `ai-${meta.level.toLowerCase()}-${now}-${Math.random().toString(36).slice(2, 7)}`,
    level: meta.level,
    topic: meta.topic.trim() || 'Tổng hợp',
    title,
    titleVi: titleVi || title,
    en,
    vi,
    source: 'ai',
    createdAt: now,
  };
}

export async function generateReadingPassage(
  config: AiProviderConfig,
  options: {
    level: PassageLevel;
    topic: string;
    length: PassageLength;
    signal?: AbortSignal;
  },
  chat: ChatFn = chatCompletion,
): Promise<ReadingPassage> {
  const topic = options.topic.trim() || 'Daily life and personal growth';
  const prompt = [
    `CEFR level: ${options.level}.`,
    `Topic: ${topic}.`,
    `Target English length: ${LENGTH_WORDS[options.length]} words.`,
    'Use clear, natural language appropriate for the requested CEFR level.',
    'Translate accurately and naturally into Vietnamese.',
  ].join('\n');

  const reply = await chat(
    config,
    [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: prompt },
    ],
    {
      temperature: 0.8,
      maxTokens: Math.max(config.maxTokens, 1600),
      signal: options.signal,
      reasoningEffort: 'low',
    },
  );

  const passage = parseGeneratedPassage(reply, { level: options.level, topic });
  if (!passage) {
    throw new Error('AI trả về định dạng không đọc được. Hãy thử lại hoặc đổi model.');
  }
  return passage;
}

export async function translatePassageWithAi(
  config: AiProviderConfig,
  passage: ReadingPassage,
  chat: ChatFn = chatCompletion,
): Promise<{ titleVi: string; vi: string }> {
  const reply = await chat(
    config,
    [
      {
        role: 'system',
        content:
          'You translate English reading passages into natural Vietnamese. Reply with ONLY JSON: {"titleVi":"...","vi":"..."}.',
      },
      {
        role: 'user',
        content: JSON.stringify({ title: passage.title, en: passage.en }),
      },
    ],
    {
      temperature: 0.2,
      maxTokens: Math.max(config.maxTokens, 1400),
      reasoningEffort: 'low',
    },
  );
  const obj = extractJsonObject(reply);
  const vi = typeof obj?.vi === 'string' ? obj.vi.trim() : '';
  const titleVi = typeof obj?.titleVi === 'string' ? obj.titleVi.trim() : passage.title;
  if (!vi) throw new Error('Không thể đọc bản dịch từ AI. Hãy thử lại.');
  return { titleVi, vi };
}

type WikiSummary = {
  type?: string;
  title?: string;
  extract?: string;
  content_urls?: { desktop?: { page?: string } };
};

export async function fetchSimpleWikiPassage(
  fetchFn: typeof fetch = fetch,
  maxAttempts = 4,
): Promise<ReadingPassage> {
  let lastError = 'Không thể lấy bài từ Simple English Wikipedia.';
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const response = await fetchFn('https://simple.wikipedia.org/api/rest_v1/page/random/summary', {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      lastError = `Wikipedia trả về lỗi ${response.status}.`;
      continue;
    }
    const data = (await response.json()) as WikiSummary;
    const extract = data.extract?.trim() ?? '';
    const title = data.title?.trim() ?? '';
    if (data.type === 'disambiguation' || !title || extract.split(/\s+/).length < 40) {
      lastError = 'Bài ngẫu nhiên quá ngắn, vui lòng bấm thử lại.';
      continue;
    }
    const now = Date.now();
    return {
      id: `wiki-${now}-${Math.random().toString(36).slice(2, 7)}`,
      level: 'B1',
      topic: 'Wikipedia',
      title,
      titleVi: title,
      en: extract,
      vi: '',
      source: 'wiki',
      sourceUrl: data.content_urls?.desktop?.page,
      createdAt: now,
    };
  }
  throw new Error(lastError);
}
