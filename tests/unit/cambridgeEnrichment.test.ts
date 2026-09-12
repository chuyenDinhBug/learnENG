import { describe, expect, it } from 'vitest';
import {
  filterPendingWords,
  flattenSenses,
  isMissingContent,
  isMissingExamples,
  isMissingMeaning,
  MISSING_VI_PLACEHOLDER,
} from '../../src/domain/cambridgeEnrichment';

const baseWord = (overrides: Record<string, unknown> = {}) => ({
  id: 'oxford-3000.0067',
  lemma: 'abandon',
  vi: MISSING_VI_PLACEHOLDER,
  example: 'Nội dung học đang được bổ sung.',
  exampleVi: '',
  examples: [],
  ...overrides,
});

describe('cambridge enrichment filter', () => {
  it('flags words with placeholder meaning', () => {
    expect(isMissingMeaning(baseWord())).toBe(true);
    expect(isMissingMeaning({ id: 'x', vi: 'từ bỏ' })).toBe(false);
  });

  it('flags words without any bilingual example', () => {
    expect(isMissingExamples(baseWord())).toBe(true);
    expect(isMissingExamples({ id: 'x', examples: [{ en: 'a', vi: 'b' }] })).toBe(false);
    expect(isMissingExamples({ id: 'x', example: 'a', exampleVi: 'b' })).toBe(false);
    expect(isMissingExamples({ id: 'x', examples: [{ en: 'a', vi: '' }] })).toBe(true);
  });

  it('combines meaning and example criteria', () => {
    expect(isMissingContent(baseWord())).toBe(true);
    expect(isMissingContent({ id: 'x', vi: 'từ bỏ', examples: [{ en: 'a', vi: 'b' }] })).toBe(false);
  });

  it('returns only pending words up to batch size', () => {
    const words = [
      baseWord({ id: '1' }),
      { id: '2', vi: 'đủ', examples: [{ en: 'a', vi: 'b' }] },
      baseWord({ id: '3' }),
    ];
    expect(filterPendingWords(words, 2).map(word => word.id)).toEqual(['1', '3']);
    expect(filterPendingWords(words, 1).map(word => word.id)).toEqual(['1']);
  });

  it('flattens a single sense without numbering', () => {
    expect(flattenSenses([
      { id: 1, cefr: 'B2', senseEn: 'x', vi: 'từ bỏ', examples: [{ en: 'a', vi: 'a1' }] },
    ])).toEqual({ vi: 'từ bỏ', examples: [{ en: 'a', vi: 'a1' }] });
  });

  it('numbers senses when a word has multiple meanings', () => {
    const flattened = flattenSenses([
      { id: 1, cefr: 'B2', senseEn: 'x', vi: 'từ bỏ', examples: [{ en: 'a', vi: 'a1' }] },
      { id: 2, cefr: 'B1', senseEn: 'y', vi: 'bỏ dở', examples: [] },
    ]);
    expect(flattened.vi).toBe('1. từ bỏ; 2. bỏ dở');
    expect(flattened.examples).toEqual([{ en: 'a', vi: 'a1' }]);
  });
});