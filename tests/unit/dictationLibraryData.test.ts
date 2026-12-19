import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateLesson, type DictationLesson } from '../../src/domain/dictation';

const lessons = JSON.parse(
  readFileSync('public/data/dictation/ted-lessons.json', 'utf8'),
) as DictationLesson[];

describe('curated dictation library', () => {
  it('contains a substantial full A2 and B1 library', () => {
    expect(lessons.filter(lesson => lesson.level === 'A2')).toHaveLength(4);
    expect(lessons.filter(lesson => lesson.level === 'B1')).toHaveLength(4);
    expect(lessons.reduce((total, lesson) => total + lesson.segments.length, 0)).toBeGreaterThanOrEqual(990);
  });

  it('contains the complete TED lesson instead of the four-segment sample', () => {
    const lesson = lessons.find(item => item.title === 'Do schools kill creativity?');
    expect(lesson?.segments.length).toBeGreaterThan(250);
    expect(lesson?.segments[0].text).toContain('Good morning');
  });

  it('has valid, ordered timestamps and no non-speech-only exercises', () => {
    for (const lesson of lessons) {
      expect(() => validateLesson(lesson)).not.toThrow();
      expect(lesson.segments.every(segment => !/^\s*[[(](?:music|applause|laughter)[\])]\s*$/i.test(segment.text))).toBe(true);
      expect(lesson.segments.every(segment => segment.text.split(/\s+/).length <= 30)).toBe(true);
      if (lesson.level === 'A2')
        expect(lesson.segments.every(segment => segment.text.split(/\s+/).length <= 15)).toBe(true);
    }
  });
});
