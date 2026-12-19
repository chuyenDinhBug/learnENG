import { cleanDictationText, type DictationLesson } from '../../domain/dictation';

/**
 * Learner corrections to a lesson's segments (text and timing). They live beside the lesson instead of inside it, so
 * they apply to read-only library lessons too, survive reloads, and do not reset the learner's progress.
 */
export type SegmentEdit = { text?: string; startSeconds?: number; endSeconds?: number };
export type LessonEdits = Record<string, SegmentEdit>;

const storageKey = 'vocab-study.dictation.edits';
export const MIN_SEGMENT_SECONDS = 0.3;

type AllEdits = Record<string, LessonEdits>;

function storage(): Storage | undefined {
  try { return window.localStorage; } catch { return undefined; }
}
function readAll(): AllEdits {
  try {
    const parsed = JSON.parse(storage()?.getItem(storageKey) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as AllEdits : {};
  } catch {
    return {};
  }
}

export function loadLessonEdits(lessonId: string): LessonEdits {
  return readAll()[lessonId] ?? {};
}

function writeLessonEdits(lessonId: string, edits: LessonEdits): void {
  const all = readAll();
  if (Object.keys(edits).length) all[lessonId] = edits;
  else delete all[lessonId];
  try {
    storage()?.setItem(storageKey, JSON.stringify(all));
  } catch {
    throw new Error('Bộ nhớ trình duyệt đã đầy, không lưu được chỉnh sửa này.');
  }
}

/** Keeps only the fields that differ from the original segment, so "no change" leaves no trace. */
export function diffSegment(
  original: { text: string; startSeconds: number; endSeconds: number },
  next: { text: string; startSeconds: number; endSeconds: number },
): SegmentEdit {
  const edit: SegmentEdit = {};
  const text = cleanDictationText(next.text);
  if (text && text !== original.text) edit.text = text;
  if (next.startSeconds !== original.startSeconds) edit.startSeconds = next.startSeconds;
  if (next.endSeconds !== original.endSeconds) edit.endSeconds = next.endSeconds;
  return edit;
}

export function saveSegmentEdit(lessonId: string, segmentId: string, edit: SegmentEdit): LessonEdits {
  const edits = { ...loadLessonEdits(lessonId) };
  if (Object.keys(edit).length) edits[segmentId] = edit;
  else delete edits[segmentId];
  writeLessonEdits(lessonId, edits);
  return edits;
}

export function applyLessonEdits(lesson: DictationLesson, edits: LessonEdits): DictationLesson {
  if (!Object.keys(edits).length) return lesson;
  return {
    ...lesson,
    segments: lesson.segments.map((segment) => {
      const edit = edits[segment.id];
      if (!edit) return segment;
      const startSeconds = Number.isFinite(edit.startSeconds) ? Math.max(0, edit.startSeconds as number) : segment.startSeconds;
      const endSeconds = Number.isFinite(edit.endSeconds) ? edit.endSeconds as number : segment.endSeconds;
      return {
        ...segment,
        text: edit.text?.trim() ? edit.text : segment.text,
        startSeconds,
        // A stored range that no longer makes sense (e.g. the lesson was re-imported) falls back to the original timing.
        ...(endSeconds - startSeconds >= MIN_SEGMENT_SECONDS ? { endSeconds } : { startSeconds: segment.startSeconds }),
      };
    }),
  };
}

/** Moves one edge of a segment by `delta` seconds, never leaving less than MIN_SEGMENT_SECONDS between the edges. */
export function nudgeTime(
  range: { startSeconds: number; endSeconds: number },
  edge: 'start' | 'end',
  delta: number,
): { startSeconds: number; endSeconds: number } {
  const round = (value: number) => Math.round(value * 100) / 100;
  if (edge === 'start') {
    return { ...range, startSeconds: round(Math.max(0, Math.min(range.startSeconds + delta, range.endSeconds - MIN_SEGMENT_SECONDS))) };
  }
  return { ...range, endSeconds: round(Math.max(range.endSeconds + delta, range.startSeconds + MIN_SEGMENT_SECONDS)) };
}

type Span = { startSeconds: number; endSeconds: number };
/** Two sentences count as sharing a boundary when the gap between them is this small. */
export const ADJACENT_GAP_SECONDS = 0.5;

/**
 * Moves one edge of `current` and, when that edge touches a neighbouring sentence (previous end or next start), moves
 * the neighbour's matching edge to the same spot, so no stretch of speech is left in a gap or counted twice.
 * Neighbours always keep at least MIN_SEGMENT_SECONDS, which also limits how far `current` can move.
 */
export function nudgeLinked(
  current: Span,
  edge: 'start' | 'end',
  delta: number,
  neighbours: { previous?: Span; next?: Span },
  linked = true,
): { current: Span; previous?: Span; next?: Span } {
  const moved = nudgeTime(current, edge, delta);
  const round = (value: number) => Math.round(value * 100) / 100;
  if (!linked) return { current: moved };
  if (edge === 'start' && neighbours.previous && Math.abs(neighbours.previous.endSeconds - current.startSeconds) <= ADJACENT_GAP_SECONDS) {
    const boundary = round(Math.max(moved.startSeconds, neighbours.previous.startSeconds + MIN_SEGMENT_SECONDS));
    return { current: { ...moved, startSeconds: boundary }, previous: { ...neighbours.previous, endSeconds: boundary } };
  }
  if (edge === 'end' && neighbours.next && Math.abs(neighbours.next.startSeconds - current.endSeconds) <= ADJACENT_GAP_SECONDS) {
    const boundary = round(Math.min(moved.endSeconds, neighbours.next.endSeconds - MIN_SEGMENT_SECONDS));
    return { current: { ...moved, endSeconds: boundary }, next: { ...neighbours.next, startSeconds: boundary } };
  }
  return { current: moved };
}

export const TIME_SNAP_SECONDS = 0.05;

/** The stretch of the video a timeline shows: the current sentence with room around it for its neighbours' edges. */
export function zoomWindow(current: Span): { start: number; end: number } {
  const pad = Math.max(1.2, (current.endSeconds - current.startSeconds) * 0.6);
  return { start: Math.max(0, current.startSeconds - pad), end: current.endSeconds + pad };
}

/** Converts a pointer position inside the zoomed strip to a time, snapped and kept inside the window. */
export function timeAtPosition(x: number, left: number, width: number, window: { start: number; end: number }): number {
  if (width <= 0) return window.start;
  const ratio = Math.min(1, Math.max(0, (x - left) / width));
  const raw = window.start + ratio * (window.end - window.start);
  return Math.round(raw / TIME_SNAP_SECONDS) * TIME_SNAP_SECONDS;
}
