import { beforeEach, describe, expect, it } from 'vitest';
import {
  deleteImportedLesson,
  listImportedLessons,
  loadDictationProgress,
  saveDictationProgress,
  saveImportedLesson,
} from '../../src/features/dictation/dictationRepository';
import type { DictationLesson } from '../../src/domain/dictation';

const lesson = (title: string): DictationLesson => ({
  id: 'youtube-Hi8Z1aQT3Lw',
  source: 'youtube-import',
  sourceUrl: 'https://www.youtube.com/watch?v=Hi8Z1aQT3Lw',
  youtubeId: 'Hi8Z1aQT3Lw',
  title,
  speaker: 'TED',
  level: 'Tự chọn',
  segments: [
    { id: 'segment-1', startSeconds: 1, endSeconds: 3, text: 'Good morning.' },
  ],
});

beforeEach(() => {
  const values = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
      clear: () => values.clear(),
      key: (index: number) => [...values.keys()][index] ?? null,
      get length() { return values.size; },
    } satisfies Storage,
  });
});

describe('imported dictation lesson persistence', () => {
  it('saves, replaces, and deletes only the matching imported lesson', () => {
    saveImportedLesson(lesson('First title'));
    saveImportedLesson({ ...lesson('Other lesson'), id: 'youtube-other01abc' });
    saveImportedLesson(lesson('Updated title'));

    expect(listImportedLessons().map(item => [item.id, item.title])).toEqual([
      ['youtube-Hi8Z1aQT3Lw', 'Updated title'],
      ['youtube-other01abc', 'Other lesson'],
    ]);

    deleteImportedLesson('youtube-Hi8Z1aQT3Lw');
    expect(listImportedLessons().map(item => item.id)).toEqual(['youtube-other01abc']);
  });

  it('deletes progress and translation together with an imported lesson', () => {
    const imported = lesson('First title');
    saveImportedLesson(imported);
    saveDictationProgress(imported, { segmentIndex: 1, completed: 1 });
    window.localStorage.setItem(`dictation-translation:${imported.id}`, '{"lessonId":"fixture"}');

    deleteImportedLesson(imported.id);

    expect(loadDictationProgress(imported)).toBeUndefined();
    expect(window.localStorage.getItem(`dictation-translation:${imported.id}`)).toBeNull();
  });

  it('restores progress only when the lesson segments are unchanged', () => {
    const original = lesson('First title');
    const changed = {
      ...original,
      segments: [{ ...original.segments[0], startSeconds: 7.003, endSeconds: 11.716 }],
    };
    const saveForLesson = saveDictationProgress as unknown as (
      lesson: DictationLesson,
      progress: { segmentIndex: number; completed: number; totalSegments: number },
    ) => void;
    const loadForLesson = loadDictationProgress as unknown as (
      lesson: DictationLesson,
    ) => { segmentIndex: number } | undefined;

    saveForLesson(original, { segmentIndex: 1, completed: 1, totalSegments: 2 });

    expect(loadForLesson(original)?.segmentIndex).toBe(1);
    expect(loadForLesson(changed)).toBeUndefined();
  });

  it('clears stale progress and translation when an imported lesson changes', () => {
    const original = lesson('First title');
    const changed = {
      ...original,
      segments: [{ ...original.segments[0], startSeconds: 7.003, endSeconds: 11.716 }],
    };
    saveImportedLesson(original);
    saveDictationProgress(original, { segmentIndex: 1, completed: 1 });
    window.localStorage.setItem(
      `dictation-translation:${original.id}`,
      JSON.stringify({ lessonId: original.id, cues: [] }),
    );

    saveImportedLesson(changed);

    expect(loadDictationProgress(original)).toBeUndefined();
    expect(window.localStorage.getItem(`dictation-translation:${original.id}`)).toBeNull();
  });

  it('does not legitimize legacy progress when hot reload saves before loading it', () => {
    const imported = lesson('First title');
    window.localStorage.setItem('vocab-study.dictation.progress', JSON.stringify({
      [imported.id]: { segmentIndex: 1, completed: 1, updatedAt: 1 },
    }));

    saveDictationProgress(imported, { segmentIndex: 1, completed: 1 });

    expect(loadDictationProgress(imported)).toBeUndefined();
  });
});

describe('random order persistence', () => {
  const twoSegments = (): DictationLesson => ({
    ...lesson('Ordered'),
    segments: [
      { id: 'segment-1', startSeconds: 1, endSeconds: 3, text: 'Good morning.' },
      { id: 'segment-2', startSeconds: 3, endSeconds: 5, text: 'Good night.' },
    ],
  });

  it('restores the saved shuffle order', () => {
    const item = twoSegments();
    saveDictationProgress(item, { segmentIndex: 1, completed: 1, order: [1, 0] });
    expect(loadDictationProgress(item)?.order).toEqual([1, 0]);
  });

  it('drops a saved order that does not match the lesson', () => {
    const item = twoSegments();
    saveDictationProgress(item, { segmentIndex: 1, completed: 1, order: [0, 0] });
    expect(loadDictationProgress(item)).toMatchObject({ segmentIndex: 1, completed: 1 });
    expect(loadDictationProgress(item)?.order).toBeUndefined();
  });
});
