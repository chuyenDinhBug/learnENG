import { sanitizeLessonText, type DictationLesson, validateLesson } from '../../domain/dictation';

const importedKey = 'vocab-study.dictation.lessons';
const progressKey = 'vocab-study.dictation.progress';
const progressSchemaKey = 'vocab-study.dictation.progress-schema';
const progressSchemaVersion = '2';
const translationKey = (lessonId: string) => `dictation-translation:${lessonId}`;
export type DictationProgress = {
  segmentIndex: number;
  completed: number;
  updatedAt: number;
  lessonRevision: string;
  /** Segment order when the learner practises in random order; absent for sequential order. */
  order?: number[];
};

function storage(): Storage | undefined {
  try { return window.localStorage; } catch { return undefined; }
}
function readJson<T>(key: string, fallback: T): T {
  try { return JSON.parse(storage()?.getItem(key) ?? '') as T; } catch { return fallback; }
}

function lessonRevision(lesson: DictationLesson): string {
  const value = [
    lesson.youtubeId,
    ...lesson.segments.map(segment =>
      `${segment.id}\u0000${segment.startSeconds}\u0000${segment.endSeconds}\u0000${segment.text}`),
  ].join('\u0001');
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return `${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`;
}

function deleteProgress(id: string): void {
  const all = readJson<Record<string, DictationProgress>>(progressKey, {});
  if (!(id in all)) return;
  delete all[id];
  storage()?.setItem(progressKey, JSON.stringify(all));
}

function prepareProgressSchemaForLoad(): boolean {
  const target = storage();
  if (!target || target.getItem(progressSchemaKey) === progressSchemaVersion)
    return true;
  target.removeItem(progressKey);
  target.setItem(progressSchemaKey, progressSchemaVersion);
  return false;
}

function prepareProgressSchemaForSave(): boolean {
  const target = storage();
  if (!target) return false;
  if (target.getItem(progressSchemaKey) === progressSchemaVersion) return true;
  if (target.getItem(progressKey)) return false;
  target.setItem(progressSchemaKey, progressSchemaVersion);
  return true;
}

export async function loadCuratedLessons(): Promise<DictationLesson[]> {
  const response = await fetch('/data/dictation/ted-lessons.json');
  if (!response.ok) throw new Error('Không thể tải thư viện bài nghe.');
  const lessons = await response.json() as DictationLesson[];
  lessons.forEach(validateLesson);
  return lessons.map(sanitizeLessonText);
}

export function listImportedLessons(): DictationLesson[] {
  return readJson(importedKey, []).map(sanitizeLessonText);
}
export function saveImportedLesson(lesson: DictationLesson): void {
  validateLesson(lesson);
  const imported = listImportedLessons();
  const previous = imported.find(item => item.id === lesson.id);
  if (previous && lessonRevision(previous) !== lessonRevision(lesson)) {
    deleteProgress(lesson.id);
    storage()?.removeItem(translationKey(lesson.id));
  }
  const existing = imported.filter(item => item.id !== lesson.id);
  try {
    storage()?.setItem(importedKey, JSON.stringify([lesson, ...existing]));
  } catch {
    throw new Error('Bộ nhớ trình duyệt đã đầy, không thể lưu bài nghe này. Hãy xoá bớt bài đã nhập rồi thử lại.');
  }
}
export function deleteImportedLesson(id: string): void {
  storage()?.setItem(importedKey, JSON.stringify(listImportedLessons().filter(item => item.id !== id)));
  deleteProgress(id);
  storage()?.removeItem(translationKey(id));
}
export function loadDictationProgress(lesson: DictationLesson): DictationProgress | undefined {
  if (!prepareProgressSchemaForLoad()) return undefined;
  const progress = readJson<Record<string, DictationProgress>>(progressKey, {})[lesson.id];
  if (progress?.lessonRevision !== lessonRevision(lesson)) return undefined;
  if (progress.order && !isPermutation(progress.order, lesson.segments.length)) {
    const { order: _discarded, ...rest } = progress;
    return rest;
  }
  return progress;
}
function isPermutation(order: unknown, length: number): order is number[] {
  if (!Array.isArray(order) || order.length !== length) return false;
  const seen = new Set(order);
  return seen.size === length && order.every(value => Number.isInteger(value) && value >= 0 && value < length);
}
export function saveDictationProgress(
  lesson: DictationLesson,
  progress: Omit<DictationProgress, 'updatedAt' | 'lessonRevision'>,
): void {
  if (!prepareProgressSchemaForSave()) return;
  const all = readJson<Record<string, DictationProgress>>(progressKey, {});
  storage()?.setItem(progressKey, JSON.stringify({
    ...all,
    [lesson.id]: {
      ...progress,
      lessonRevision: lessonRevision(lesson),
      updatedAt: Date.now(),
    },
  }));
}
