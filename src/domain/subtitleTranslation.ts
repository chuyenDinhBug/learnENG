import type { DictationLesson, DictationSegment } from './dictation';

export type TranslationCue = {
  segmentId?: string;
  startSeconds: number;
  endSeconds: number;
  text: string;
};

export type DictationTranslationTrack = {
  lessonId: string;
  language: string;
  sourceName: string;
  importedAt: number;
  cues: TranslationCue[];
};

export function buildTranslationPrompt(lesson: DictationLesson): string {
  const source = lesson.segments.map((segment) => ({
    segmentId: segment.id,
    startSeconds: segment.startSeconds,
    endSeconds: segment.endSeconds,
    text: segment.text,
  }));
  return [
    'Bạn là biên dịch viên phụ đề tiếng Anh sang tiếng Việt.',
    `Hãy dịch toàn bộ phụ đề của video “${lesson.title}” sang tiếng Việt tự nhiên, đúng ngữ cảnh và phù hợp cho người học tiếng Anh.`,
    '',
    'YÊU CẦU BẮT BUỘC:',
    '- Chỉ trả về JSON hợp lệ, không dùng Markdown và không giải thích.',
    '- Giữ nguyên segmentId, startSeconds và endSeconds.',
    '- Giữ nguyên số lượng phần tử và thứ tự.',
    '- Mỗi trường text trong kết quả chỉ chứa bản dịch tiếng Việt.',
    '- Không gộp, tách hoặc bỏ bất kỳ segment nào.',
    '',
    'FORMAT KẾT QUẢ:',
    '[{"segmentId":"segment-id","startSeconds":0,"endSeconds":2.5,"text":"Bản dịch tiếng Việt"}]',
    '',
    'DỮ LIỆU CẦN DỊCH:',
    JSON.stringify(source, null, 2),
  ].join('\n');
}

function timestampSeconds(value: string): number | null {
  const match = value.trim().match(/(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{3})/);
  if (!match) return null;
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]) + Number(match[4]) / 1000;
}

function cleanCueText(value: string): string {
  return value
    .replace(/<[^>]+>/g, '')
    .replace(/\{\\[^}]+}/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function validCue(value: unknown): TranslationCue | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Record<string, unknown>;
  const startSeconds = Number(item.startSeconds ?? item.start ?? item.from);
  const endSeconds = Number(item.endSeconds ?? item.end ?? item.to);
  const text = cleanCueText(String(item.text ?? item.translation ?? item.vi ?? ''));
  if (!Number.isFinite(startSeconds) || !Number.isFinite(endSeconds) || endSeconds <= startSeconds || !text) return null;
  const segmentId = typeof item.segmentId === 'string' ? item.segmentId : undefined;
  return { segmentId, startSeconds, endSeconds, text };
}

export function parseTranslationSubtitles(content: string, sourceName = 'translation.json'): TranslationCue[] {
  const trimmed = content.trim().replace(/^\uFEFF/, '');
  if (!trimmed) return [];
  if (sourceName.toLocaleLowerCase().endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const values = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' && parsed
          ? ((parsed as Record<string, unknown>).cues ?? (parsed as Record<string, unknown>).segments)
          : [];
      return (Array.isArray(values) ? values : []).map(validCue).filter((cue): cue is TranslationCue => Boolean(cue));
    } catch {
      return [];
    }
  }

  const blocks = trimmed.replace(/^WEBVTT[^\n]*\n+/i, '').split(/\r?\n\s*\r?\n/);
  const cues: TranslationCue[] = [];
  for (const block of blocks) {
    const lines = block.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const timingIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingIndex < 0) continue;
    const [rawStart, rawEnd] = lines[timingIndex].split('-->');
    const startSeconds = timestampSeconds(rawStart);
    const endSeconds = timestampSeconds(rawEnd?.split(/\s+/)[0] ?? '');
    const text = cleanCueText(lines.slice(timingIndex + 1).join(' '));
    if (startSeconds === null || endSeconds === null || endSeconds <= startSeconds || !text) continue;
    cues.push({ startSeconds, endSeconds, text });
  }
  return cues.sort((left, right) => left.startSeconds - right.startSeconds);
}

export function translationForSegment(
  segment: Pick<DictationSegment, 'id' | 'startSeconds' | 'endSeconds'>,
  cues: TranslationCue[],
): string {
  const exact = cues.find((cue) => cue.segmentId === segment.id);
  if (exact) return exact.text;
  const overlapping = cues.filter(
    (cue) => cue.endSeconds > segment.startSeconds && cue.startSeconds < segment.endSeconds,
  );
  if (overlapping.length) return [...new Set(overlapping.map((cue) => cue.text))].join(' ');

  const midpoint = (segment.startSeconds + segment.endSeconds) / 2;
  const nearest = cues
    .map((cue) => ({ cue, distance: Math.abs((cue.startSeconds + cue.endSeconds) / 2 - midpoint) }))
    .sort((left, right) => left.distance - right.distance)[0];
  return nearest && nearest.distance <= 2 ? nearest.cue.text : '';
}
