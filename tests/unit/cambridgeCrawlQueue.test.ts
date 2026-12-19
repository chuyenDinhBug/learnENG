import { describe, expect, it } from 'vitest';
import { buildCrawlQueue, cambridgeSlug, LEVELS } from '../../scripts/cambridge-crawl-queue.mjs';

const catalogue = [
  { id: 'ox-a1', lemma: 'apple', cefr: 'A1' },
  { id: 'ox-b1', lemma: 'ability', cefr: 'B1' },
  { id: 'ox-b2', lemma: 'abandon', cefr: 'B2' },
  { id: 'ox-a2', lemma: 'airport', cefr: 'A2' },
  { id: 'ox-b2-done', lemma: 'accept', cefr: 'B2' },
  { id: 'ox-rock', lemma: 'rock (music)', cefr: 'A2' },
  { id: 'ox-last', lemma: 'last1 (taking time)', cefr: 'A2' },
  { id: 'ox-junk', lemma: 'adv. B1', cefr: 'B1' },
];

describe('cambridgeSlug', () => {
  it('strips disambiguators, homograph digits and superscripts', () => {
    expect(cambridgeSlug('rock (music)')).toBe('rock');
    expect(cambridgeSlug('last1 (taking time)')).toBe('last');
    expect(cambridgeSlug('lie2 (tell a lie)')).toBe('lie');
    expect(cambridgeSlug('secre¹tary')).toBe('secretary');
  });

  it('leaves plain lemmas untouched', () => {
    expect(cambridgeSlug('abandon')).toBe('abandon');
    expect(cambridgeSlug('e-mail')).toBe('e-mail');
  });
});

describe('buildCrawlQueue', () => {
  it('exposes levels high-to-low', () => {
    expect(LEVELS).toEqual(['B2', 'B1', 'A2', 'A1']);
  });

  it('sorts pending words high-to-low then by lemma, skipping those with cambridge', () => {
    const records = new Map([['ox-b2-done', { id: 'ox-b2-done', cambridge: { url: 'x' } }]]);
    const queue = buildCrawlQueue({ catalogue, records });
    expect(queue.map((item) => item.id)).toEqual(['ox-b2', 'ox-b1', 'ox-a2', 'ox-last', 'ox-rock', 'ox-a1']);
  });

  it('respects minLevel (includes that level and everything above)', () => {
    const records = new Map([['ox-b2-done', { id: 'ox-b2-done', cambridge: { url: 'x' } }]]);
    const queue = buildCrawlQueue({ catalogue, records, minLevel: 'B1' });
    expect(queue.map((item) => item.cefr)).toEqual(['B2', 'B1']);
  });

  it('applies a positive limit after sorting', () => {
    const records = new Map([['ox-b2-done', { id: 'ox-b2-done', cambridge: { url: 'x' } }]]);
    const queue = buildCrawlQueue({ catalogue, records, limit: 2 });
    expect(queue.map((item) => item.id)).toEqual(['ox-b2', 'ox-b1']);
  });

  it('drops PDF garbage fragments like "adv. B1"', () => {
    const queue = buildCrawlQueue({ catalogue, records: new Map() });
    expect(queue.find((item) => item.id === 'ox-junk')).toBeUndefined();
  });
});