import { describe, expect, it } from 'vitest';
import {
  buildCambridgePrompt,
  filterPendingWords,
  flattenSenses,
  importCambridgeRecords,
  isMissingContent,
  isMissingExamples,
  isMissingMeaning,
  MISSING_VI_PLACEHOLDER,
  parseCambridgeImport,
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

describe('buildCambridgePrompt', () => {
  it('embeds id, lemma, pos, cefr and cambridge url for every word', () => {
    const prompt = buildCambridgePrompt([
      { id: 'oxford-3000.0067', lemma: 'abandon', pos: 'verb', cefr: 'B2', cambridgeUrl: 'https://dictionary.cambridge.org/dictionary/english/abandon' },
    ]);
    expect(prompt).toContain('oxford-3000.0067');
    expect(prompt).toContain('"lemma": "abandon"');
    expect(prompt).toContain('"pos": "verb"');
    expect(prompt).toContain('"cefr": "B2"');
    expect(prompt).toContain('https://dictionary.cambridge.org/dictionary/english/abandon');
  });

  it('instructs a single valid JSON array output', () => {
    const prompt = buildCambridgePrompt([]);
    expect(prompt).toContain('JSON array');
    expect(prompt).toContain('not-found');
    expect(prompt).toContain('cefr');
  });

  it('includes every lemma of the batch', () => {
    const words = ['abandon', 'accept', 'access'].map((lemma, index) => ({
      id: `oxford-3000.0${index}`,
      lemma,
      pos: 'noun',
      cefr: 'A2',
      cambridgeUrl: `https://dictionary.cambridge.org/dictionary/english/${lemma}`,
    }));
    const prompt = buildCambridgePrompt(words);
    for (const word of words) expect(prompt).toContain(word.lemma);
  });
});

const sampleJson = `[
  { "id": "w1", "lemma": "abandon", "senses": [ { "id": 1, "cefr": "B2", "senseEn": "x", "vi": "từ bỏ", "examples": [ { "en": "a", "vi": "a-vi" } ] } ] },
  { "id": "w2", "lemma": "gone", "status": "not-found" },
  { "id": "w3", "lemma": "bad", "senses": [] }
]`;

describe('parseCambridgeImport', () => {
  it('parses a valid JSON array', () => {
    const records = parseCambridgeImport(sampleJson);
    expect(records).toHaveLength(3);
    expect(records[0].senses?.[0].vi).toBe('từ bỏ');
    expect(records[1].status).toBe('not-found');
    expect(records[2]).toMatchObject({ id: 'w3', senses: [] });
  });

  it('throws on invalid JSON', () => {
    expect(() => parseCambridgeImport('{ not json')).toThrow('JSON không hợp lệ');
  });

  it('throws when the top level is not an array', () => {
    expect(() => parseCambridgeImport('{"id":"w1"}')).toThrow('JSON phải là một mảng');
  });
});

describe('importCambridgeRecords', () => {
  const existing = new Map<string, { id: string; vi: string; example: string; exampleVi: string; examples: Array<{ en: string; vi: string }> }>([
    ['w1', { id: 'w1', vi: 'Chưa có nghĩa tiếng Việt', example: '', exampleVi: '', examples: [] }],
    ['w3', { id: 'w3', vi: 'Chưa có nghĩa tiếng Việt', example: '', exampleVi: '', examples: [] }],
    ['w4', { id: 'w4', vi: 'đủ', example: '', exampleVi: '', examples: [{ en: 'a', vi: 'b' }] }],
  ]);

  it('imports valid records and reports not-found separately', () => {
    const result = importCambridgeRecords(parseCambridgeImport(sampleJson), existing);
    expect(result.imported).toBe(1);
    expect(result.notFound).toBe(1);
    expect(result.skippedInvalid).toEqual([{ id: 'w3', reason: 'thiếu senses' }]);
  });

  it('overwrites vi and examples while keeping existing word fields', () => {
    const [updated] = importCambridgeRecords(parseCambridgeImport(sampleJson), existing).updated;
    expect(updated).toMatchObject({ id: 'w1', vi: 'từ bỏ', example: 'a', exampleVi: 'a-vi' });
    expect(updated.senses[0].cefr).toBe('B2');
    expect(updated.examples).toEqual([{ en: 'a', vi: 'a-vi' }]);
  });

  it('skips unknown ids', () => {
    const result = importCambridgeRecords(
      [{ id: 'zzz', senses: [{ id: 1, cefr: 'A1', senseEn: 'x', vi: 'v', examples: [] }] }],
      existing,
    );
    expect(result.imported).toBe(0);
    expect(result.skippedInvalid[0].reason).toBe('id không tồn tại');
  });

  it('rejects senses with empty vi or malformed examples', () => {
    const records = [
      { id: 'w1', senses: [{ id: 1, cefr: 'A1', senseEn: 'x', vi: '', examples: [] }] },
      { id: 'w1', senses: [{ id: 1, cefr: 'A1', senseEn: 'x', vi: 'v', examples: [{ en: '', vi: 'x' }] }] },
    ];
    const result = importCambridgeRecords(records, existing);
    expect(result.imported).toBe(0);
    expect(result.skippedInvalid[0].reason).toContain('sense không hợp lệ');
  });

  it('uses the last record when ids are duplicated', () => {
    const result = importCambridgeRecords([
      { id: 'w1', senses: [{ id: 1, cefr: 'A1', senseEn: 'x', vi: 'cũ', examples: [] }] },
      { id: 'w1', senses: [{ id: 1, cefr: 'A2', senseEn: 'y', vi: 'mới', examples: [] }] },
    ], existing);
    expect(result.imported).toBe(1);
    expect(result.updated[0].vi).toBe('mới');
  });

  it('numbers senses when a word has multiple meanings', () => {
    const result = importCambridgeRecords([{
      id: 'w1',
      senses: [
        { id: 1, cefr: 'B2', senseEn: 'x', vi: 'từ bỏ', examples: [{ en: 'a', vi: 'a1' }] },
        { id: 2, cefr: 'B1', senseEn: 'y', vi: 'bỏ dở', examples: [{ en: 'b', vi: 'b1' }] },
      ],
    }], existing);
    expect(result.updated[0].vi).toBe('1. từ bỏ; 2. bỏ dở');
    expect(result.updated[0].examples).toHaveLength(2);
  });

  it('accepts senses with empty examples', () => {
    const result = importCambridgeRecords([
      { id: 'w4', senses: [{ id: 1, cefr: 'A1', senseEn: 'x', vi: 'nghĩa mới', examples: [] }] },
    ], existing);
    expect(result.imported).toBe(1);
    expect(result.updated[0].vi).toBe('nghĩa mới');
  });
});