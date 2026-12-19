import { describe, expect, it } from 'vitest';
import { cleanDictationText, sanitizeLessonText, validateLesson } from '../../src/domain/dictation';

describe('dictation lesson validation', () => {
  it('rejects overlapping segments', () => {
    expect(() => validateLesson({ segments: [
      { id: 'one', startSeconds: 2, endSeconds: 6, text: 'First sentence.' },
      { id: 'two', startSeconds: 5, endSeconds: 9, text: 'Second sentence.' },
    ] })).toThrow(/overlap/i);
  });

  it('accepts ordered, non-empty segments', () => {
    expect(() => validateLesson({ segments: [
      { id: 'one', startSeconds: 2, endSeconds: 6, text: 'First sentence.' },
      { id: 'two', startSeconds: 7, endSeconds: 9, text: 'Second sentence.' },
    ] })).not.toThrow();
  });
});

describe('cleanDictationText', () => {
  it('decodes HTML entities including angle brackets', () => {
    expect(cleanDictationText('Good &gt;&gt; morning &amp; more &lt;fun&gt;.')).toBe('Good morning & more fun.');
  });

  it('decodes numeric entities', () => {
    expect(cleanDictationText('You&#39;re here &#x1F600;')).toBe('You\'re here 😀');
  });

  it('strips HTML tags', () => {
    expect(cleanDictationText('<i>Hello</i> <b>world</b>')).toBe('Hello world');
  });

  it('strips non-speech bracket markers that trail text', () => {
    expect(cleanDictationText('She said [inaudible] goodbye [Music] now')).toBe('She said goodbye now');
    expect(cleanDictationText('[Applause] Thank you [Cheers] [BLANK_AUDIO] all.')).toBe('Thank you all.');
    expect(cleanDictationText('♪ la la ♪ (laughs) hello (really) there')).toBe('la la hello (really) there');
  });

  it('collapses whitespace', () => {
    expect(cleanDictationText('  spaced\t out  ')).toBe('spaced out');
  });

  it('is idempotent', () => {
    const dirty = '[Music] Good &gt; morning &amp; stay &lt;strong&gt;.';
    expect(cleanDictationText(cleanDictationText(dirty))).toBe(cleanDictationText(dirty));
  });
});

describe('sanitizeLessonText', () => {
  const baseLesson = {
    id: 'lesson-1',
    source: 'youtube-import' as const,
    title: 'Lesson',
    level: 'B1',
    youtubeId: 'video-id',
  };

  it('cleans segment text and drops marker-only segments', () => {
    const cleaned = sanitizeLessonText({
      ...baseLesson,
      segments: [
        { id: 'segment-1', startSeconds: 0, endSeconds: 3, text: '[Music] Good morning.' },
        { id: 'segment-2', startSeconds: 4, endSeconds: 6, text: '[Applause]' },
        { id: 'segment-3', startSeconds: 7, endSeconds: 9, text: 'Thanks &gt; for listening' },
      ],
    });
    expect(cleaned.segments).toEqual([
      { id: 'segment-1', startSeconds: 0, endSeconds: 3, text: 'Good morning.' },
      { id: 'segment-3', startSeconds: 7, endSeconds: 9, text: 'Thanks for listening' },
    ]);
  });

  it('leaves already-clean lessons untouched', () => {
    const lesson = {
      ...baseLesson,
      segments: [{ id: 'one', startSeconds: 1, endSeconds: 3, text: 'Good morning.' }],
    };
    expect(sanitizeLessonText(lesson)).toEqual(lesson);
  });
});
