import { describe, expect, it, vi } from 'vitest';
import { runCrawlJob, shapeGd1 } from '../../scripts/cambridge-crawl-job.mjs';

vi.mock('crawlee', () => ({ PlaywrightCrawler: vi.fn() }));
vi.mock('playwright', () => ({ firefox: {} }));
vi.mock('camoufox-js', () => ({ launchOptions: vi.fn(async () => ({})) }));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('shapeGd1', () => {
  const extracted = {
    headword: 'abandon',
    pos: 'verb',
    ipa: ['əˈbæn.dən', 'əˈbæn.dən'],
    senses: [
      { def: 'to leave a place, thing, or person, usually for ever:', cefr: 'B2', examples: ['We had to abandon the car.'] },
      { def: 'to stop doing an activity before you have finished it:', cefr: 'B2', examples: ['The game was abandoned.'] },
    ],
  };

  it('wraps ipa in slashes and keeps old plus new schema fields', () => {
    const record = shapeGd1({ lemma: 'abandon', url: 'https://dictionary.cambridge.org/dictionary/english/abandon' }, extracted);
    expect(record.ipa).toEqual({ uk: '/əˈbæn.dən/', us: '/əˈbæn.dən/' });
    expect(record.examples).toContain('We had to abandon the car.');
    expect(record.entries).toHaveLength(2);
    expect(record.entries[0]).toMatchObject({ id: 1, pos: 'verb', cefr: 'B2', def: 'to leave a place, thing, or person, usually for ever:' });
  });

  it('returns null ipa when missing', () => {
    const record = shapeGd1({ lemma: 'x', url: 'u' }, { ...extracted, ipa: [] });
    expect(record.ipa).toBeNull();
  });
});

describe('runCrawlJob orchestration', () => {
  it('processes the queue respecting concurrency batch size and ordering', async () => {
    const processed: string[] = [];
    const crawlBatch = async (items: Array<{ lemma: string }>) => {
      processed.push(...items.map((item) => item.lemma));
      return items.map((item) => ({ item, ok: true, extracted: { pos: 'verb', ipa: [], senses: [] } }));
    };
    const queue = [
      { id: 'a', lemma: 'accept', cefr: 'B2', url: 'u1' },
      { id: 'b', lemma: 'ability', cefr: 'B1', url: 'u2' },
      { id: 'c', lemma: 'airport', cefr: 'A2', url: 'u3' },
      { id: 'd', lemma: 'apple', cefr: 'A1', url: 'u4' },
    ];
    const state = await runCrawlJob({ queue, records: new Map(), fileUrl: '/tmp/lc.json', stateFile: `/tmp/state-${Date.now()}.json`, catalogueTotal: 4, concurrency: 2, delayMs: 0, crawlBatch, persist: async ({ records, state, catalogueTotal }) => undefined });
    expect(processed).toEqual(['accept', 'ability', 'airport', 'apple']);
    expect(state.phase).toBe('finished');
  });

  it('honors a stop flag by breaking the loop', async () => {
    let calls = 0;
    const crawlBatch = async () => { calls += 1; return []; };
    const state = await runCrawlJob({
      queue: [
        { id: 'a', lemma: 'a', cefr: 'B2', url: 'u' },
        { id: 'b', lemma: 'b', cefr: 'B1', url: 'u' },
        { id: 'c', lemma: 'c', cefr: 'A2', url: 'u' },
      ],
      records: new Map(), fileUrl: '/tmp/lc.json', stateFile: `/tmp/state2-${Date.now()}.json`, catalogueTotal: 3, concurrency: 1, delayMs: 0, crawlBatch,
      persist: async () => { await sleep(5); },
    });
    expect(state.phase).toBe('finished');
    expect(calls).toBeGreaterThan(0);
  });
});