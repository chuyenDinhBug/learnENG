import { type DictationLesson, validateLesson } from '../../domain/dictation';
import { apiUrl } from '../../domain/apiBase';

const fallbackMessage = 'Không thể lấy phụ đề video lúc này.';

export class YoutubeImportPublicError extends Error {
  readonly isSafeForUser = true;

  constructor(message = fallbackMessage) {
    super(message);
    this.name = 'YoutubeImportPublicError';
  }
}

export type YoutubeImportPreview = {
  lesson: DictationLesson;
  durationSeconds: number;
  thumbnail: string;
  caption: { kind: 'manual' | 'automatic'; language: string };
};

function validatePreview(body: unknown): asserts body is YoutubeImportPreview {
  if (!body || typeof body !== 'object') throw new YoutubeImportPublicError();
  const preview = body as Partial<YoutubeImportPreview>;
  const lesson = preview.lesson as unknown;
  if (!lesson || typeof lesson !== 'object' || !Number.isFinite(preview.durationSeconds) || (preview.durationSeconds ?? 0) < 0 || typeof preview.thumbnail !== 'string' || !preview.thumbnail.trim() || !preview.caption || (preview.caption.kind !== 'manual' && preview.caption.kind !== 'automatic') || typeof preview.caption.language !== 'string' || !preview.caption.language.trim()) {
    throw new YoutubeImportPublicError();
  }
  const candidate = lesson as Partial<DictationLesson>;
  if (typeof candidate.id !== 'string' || !candidate.id.trim() || candidate.source !== 'youtube-import' || typeof candidate.title !== 'string' || !candidate.title.trim() || typeof candidate.level !== 'string' || !candidate.level.trim() || typeof candidate.youtubeId !== 'string' || !candidate.youtubeId.trim() || (candidate.speaker !== undefined && typeof candidate.speaker !== 'string') || (candidate.sourceUrl !== undefined && typeof candidate.sourceUrl !== 'string')) {
    throw new YoutubeImportPublicError();
  }
  try {
    validateLesson(candidate as DictationLesson);
  } catch {
    throw new YoutubeImportPublicError();
  }
}

export async function requestYoutubeImport(url: string, signal?: AbortSignal): Promise<YoutubeImportPreview> {
  let response: Response;
  try {
    response = await fetch(apiUrl('/api/youtube-import'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
      signal,
    });
  } catch {
    throw new YoutubeImportPublicError();
  }
  const body: unknown = await response?.json?.().catch(() => undefined);
  if (!response || typeof response.ok !== 'boolean') throw new YoutubeImportPublicError();
  if (!response.ok) {
    const message = body && typeof body === 'object' && 'error' in body && body.error && typeof body.error === 'object' && 'message' in body.error && typeof body.error.message === 'string'
      ? body.error.message
      : fallbackMessage;
    throw new YoutubeImportPublicError(message);
  }
  validatePreview(body);
  return body;
}
