import { beforeEach, describe, expect, it } from 'vitest';
import type { DictationLesson } from '../../src/domain/dictation';
import { applyLessonEdits, diffSegment, loadLessonEdits, nudgeLinked, nudgeTime, saveSegmentEdit, timeAtPosition, zoomWindow } from '../../src/features/dictation/lessonEdits';

const lesson: DictationLesson = {
  id: 'l1', source: 'youtube', title: 'T', level: 'A2', youtubeId: 'abc',
  segments: [
    { id: 's1', startSeconds: 1, endSeconds: 3, text: 'Hello there.' },
    { id: 's2', startSeconds: 4, endSeconds: 6, text: 'Good bye.' },
  ],
};

describe('lesson edits', () => {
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

  it('persists an edit per lesson and segment and applies it on the next load', () => {
    saveSegmentEdit('l1', 's1', { text: 'Hello there, friend.', endSeconds: 3.4 });
    const edits = loadLessonEdits('l1');
    const applied = applyLessonEdits(lesson, edits);
    expect(applied.segments[0]).toMatchObject({ text: 'Hello there, friend.', startSeconds: 1, endSeconds: 3.4 });
    expect(applied.segments[1]).toEqual(lesson.segments[1]);
    expect(lesson.segments[0].text).toBe('Hello there.');
  });

  it('returns the same lesson object when nothing was edited', () => {
    expect(applyLessonEdits(lesson, {})).toBe(lesson);
  });

  it('drops an edit that matches the original, so reset leaves no trace', () => {
    const original = lesson.segments[0];
    expect(diffSegment(original, original)).toEqual({});
    saveSegmentEdit('l1', 's1', { text: 'x y' });
    saveSegmentEdit('l1', 's1', {});
    expect(loadLessonEdits('l1')).toEqual({});
    expect(window.localStorage.getItem('vocab-study.dictation.edits')).toBe('{}');
  });

  it('records only the changed fields and cleans the new text', () => {
    expect(diffSegment(lesson.segments[0], { text: 'Hello [music] there.', startSeconds: 1, endSeconds: 3.5 }))
      .toEqual({ endSeconds: 3.5 });
    expect(diffSegment(lesson.segments[0], { text: 'Hi there.', startSeconds: 0.8, endSeconds: 3 }))
      .toEqual({ text: 'Hi there.', startSeconds: 0.8 });
  });

  it('ignores blank text and falls back to the original timing when a stored range is unusable', () => {
    const applied = applyLessonEdits(lesson, { s1: { text: '   ', startSeconds: 5, endSeconds: 5.1 } });
    expect(applied.segments[0]).toEqual(lesson.segments[0]);
  });

  it('nudges one edge without crossing the other or going below zero', () => {
    expect(nudgeTime({ startSeconds: 1, endSeconds: 3 }, 'start', -0.5)).toEqual({ startSeconds: 0.5, endSeconds: 3 });
    expect(nudgeTime({ startSeconds: 0.2, endSeconds: 3 }, 'start', -0.5).startSeconds).toBe(0);
    expect(nudgeTime({ startSeconds: 1, endSeconds: 3 }, 'start', 5).startSeconds).toBe(2.7);
    expect(nudgeTime({ startSeconds: 1, endSeconds: 3 }, 'end', -5).endSeconds).toBe(1.3);
    expect(nudgeTime({ startSeconds: 1, endSeconds: 3 }, 'end', 0.1).endSeconds).toBe(3.1);
  });

  it('survives corrupt storage', () => {
    window.localStorage.setItem('vocab-study.dictation.edits', '[1,2');
    expect(loadLessonEdits('l1')).toEqual({});
    expect(() => saveSegmentEdit('l1', 's1', { text: 'ok text' })).not.toThrow();
  });
});

describe('linked boundary nudging', () => {
  const prev = { startSeconds: 0, endSeconds: 1 };
  const cur = { startSeconds: 1.1, endSeconds: 3 };
  const next = { startSeconds: 3.2, endSeconds: 5 };

  it('moves the previous sentence end together with the current start', () => {
    const result = nudgeLinked(cur, 'start', 0.5, { previous: prev, next });
    expect(result.current.startSeconds).toBe(1.6);
    expect(result.previous).toEqual({ startSeconds: 0, endSeconds: 1.6 });
    expect(result.next).toBeUndefined();
  });

  it('moves the next sentence start together with the current end', () => {
    const result = nudgeLinked(cur, 'end', -0.5, { previous: prev, next });
    expect(result.current.endSeconds).toBe(2.5);
    expect(result.next).toEqual({ startSeconds: 2.5, endSeconds: 5 });
  });

  it('leaves a neighbour alone when it is not adjacent or linking is off', () => {
    expect(nudgeLinked({ startSeconds: 4, endSeconds: 6 }, 'start', -0.5, { previous: prev }).previous).toBeUndefined();
    expect(nudgeLinked(cur, 'start', 0.5, { previous: prev }, false).previous).toBeUndefined();
  });

  it('stops the boundary before a neighbour shrinks below the minimum length', () => {
    const result = nudgeLinked({ startSeconds: 1.1, endSeconds: 3 }, 'start', -0.5, { previous: { startSeconds: 0.5, endSeconds: 1 } });
    expect(result.current.startSeconds).toBe(0.8);
    expect(result.previous?.endSeconds).toBe(0.8);
  });
});

describe('timeline helpers', () => {
  it('zooms to the sentence with room around it and never before zero', () => {
    expect(zoomWindow({ startSeconds: 10, endSeconds: 14 })).toEqual({ start: 7.6, end: 16.4 });
    expect(zoomWindow({ startSeconds: 0.5, endSeconds: 1.5 })).toEqual({ start: 0, end: 2.7 });
  });

  it('turns a pointer position into a snapped time inside the window', () => {
    const win = { start: 10, end: 20 };
    expect(timeAtPosition(150, 100, 200, win)).toBe(12.5);
    expect(timeAtPosition(0, 100, 200, win)).toBe(10);
    expect(timeAtPosition(999, 100, 200, win)).toBe(20);
    expect(timeAtPosition(131, 100, 200, win)).toBe(11.55);
  });
});
