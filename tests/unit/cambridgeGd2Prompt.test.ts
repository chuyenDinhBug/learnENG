import { describe, expect, it } from 'vitest';
import { buildGd2Prompt, sortByLevelThenLemma } from '../../scripts/cambridge-gd2-prompt.mjs';

const record = (id: string, cefr: string, pos: string, def = 'def') => ({
  id, lemma: id, cefr, pos, cambridge: {
    url: `u/${id}`, ipa: { uk: '/x/', us: '/y/' }, fetchedAt: 't',
    entries: [{ id: 1, pos, def, cefr, examples: ['Example 1.'] }],
    examples: ['Example 1.'],
  },
});

describe('GD2 prompt', () => {
  it('sorts records high-to-low then by lemma', () => {
    const sorted = sortByLevelThenLemma([
      record('b1-word', 'B1', 'noun'),
      record('a1-apple', 'A1', 'noun'),
      record('b2-abandon', 'B2', 'verb'),
      record('a2-airport', 'A2', 'noun'),
    ]);
    expect(sorted.map((item) => item.id)).toEqual(['b2-abandon', 'b1-word', 'a2-airport', 'a1-apple']);
  });

  it('includes translation instructions and importable output shape', () => {
    const prompt = buildGd2Prompt([record('b2-abandon', 'B2', 'verb')], { minLevel: null });
    expect(prompt).toContain('B2');
    expect(prompt).toContain('"senses"');
    expect(prompt).toContain('"vi"');
  });

  it('excludes legacy cambridge records that lack a lemma', () => {
    const sorted = sortByLevelThenLemma([{ id: 'legacy', status: 'cambridge-ready', cambridge: { url: 'u', ipa: null } }]);
    expect(sorted).toEqual([]);
    const prompt = buildGd2Prompt([{ id: 'legacy', cambridge: { url: 'u' } }]);
    expect(prompt).not.toContain('legacy');
  });
});