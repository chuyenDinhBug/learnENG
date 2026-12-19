import { describe, expect, it } from 'vitest';
import { buildCarouselExamples, nextExampleIndex, previousExampleIndex } from '../../src/domain/exampleCarousel';

describe('example carousel indices', () => {
  it('wraps the next arrow from the final example', () => {
    expect(nextExampleIndex(4, 5)).toBe(0);
  });

  it('wraps the previous arrow from the first example', () => {
    expect(previousExampleIndex(0, 5)).toBe(4);
  });

  it('keeps a one-example carousel on its only example', () => {
    expect(nextExampleIndex(0, 1)).toBe(0);
    expect(previousExampleIndex(0, 1)).toBe(0);
  });
});

describe('buildCarouselExamples', () => {
  const word = (overrides: Record<string, unknown> = {}) => ({
    pos: 'verb',
    senses: [
      { id: 1, cefr: 'B2', senseEn: 'x', vi: 'từ bỏ', examples: [{ en: 'a', vi: 'a1' }, { en: 'b', vi: 'b1' }] },
      { id: 2, cefr: 'B1', senseEn: 'y', vi: 'bỏ dở', examples: [{ en: 'c', vi: 'c1' }] },
    ],
    ...overrides,
  });

  it('labels each example by sense with cefr, in sense order', () => {
    expect(buildCarouselExamples(word())).toEqual([
      { context: 'Nghĩa 1 · từ bỏ · B2', sentence: 'a', vi: 'a1' },
      { context: 'Nghĩa 1 · từ bỏ · B2', sentence: 'b', vi: 'b1' },
      { context: 'Nghĩa 2 · bỏ dở · B1', sentence: 'c', vi: 'c1' },
    ]);
  });

  it('skips senses without examples but keeps the others', () => {
    expect(buildCarouselExamples(word({
      senses: [
        { id: 1, cefr: 'B2', senseEn: 'x', vi: 'từ bỏ', examples: [] },
        { id: 2, cefr: 'B1', senseEn: 'y', vi: 'bỏ dở', examples: [{ en: 'c', vi: 'c1' }] },
      ],
    }))).toEqual([
      { context: 'Nghĩa 2 · bỏ dở · B1', sentence: 'c', vi: 'c1' },
    ]);
  });

  it('falls back to pooled examples when the word has no senses', () => {
    expect(buildCarouselExamples({ pos: 'verb', examples: [{ en: 'a', vi: 'a1' }] })).toEqual([
      { context: 'Ví dụ thực tế', sentence: 'a', vi: 'a1' },
    ]);
  });

  it('falls back to a single example pair when only example/exampleVi exist', () => {
    expect(buildCarouselExamples({ pos: 'verb', example: 'a', exampleVi: 'a1' })).toEqual([
      { context: 'Ví dụ thực tế', sentence: 'a', vi: 'a1' },
    ]);
  });

  it('returns empty for a word without any example content', () => {
    expect(buildCarouselExamples({ pos: 'verb' })).toEqual([]);
    expect(buildCarouselExamples({ pos: 'verb', example: 'Nội dung học đang được bổ sung.' })).toEqual([]);
  });
});
