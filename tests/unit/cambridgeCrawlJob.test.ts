import { describe, expect, it, vi } from 'vitest';
import { runCrawlJob, shapeGd1 } from '../../scripts/cambridge-crawl-job.mjs';
import { readJobState, writeJobState } from '../../scripts/cambridge-crawl-state.mjs';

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

  it('folds empty senses into empty entries, null ipa and empty examples', () => {
    const record = shapeGd1({ lemma: 'x', url: 'u' }, { ipa: [] , senses: [] });
    expect(record.entries).toEqual([]);
    expect(record.ipa).toBeNull();
    expect(record.examples).toEqual([]);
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
    const stateFile = `/tmp/crawl-stop-${Date.now()}.json`;
    let calls = 0;
    const crawlBatch = async (items: Array<{ lemma: string }>) => {
      calls += 1;
      await writeJobState({ ...(await readJobState(stateFile)), phase: 'stopping' }, stateFile);
      return items.map((item) => ({ item, ok: false, error: 'x' }));
    };
    const state = await runCrawlJob({
      queue: [
        { id: 'a', lemma: 'a', cefr: 'B2', url: 'u' },
        { id: 'b', lemma: 'b', cefr: 'B1', url: 'u' },
        { id: 'c', lemma: 'c', cefr: 'A2', url: 'u' },
      ],
      records: new Map(), fileUrl: '/tmp/lc.json', stateFile, catalogueTotal: 3, concurrency: 1, delayMs: 0, crawlBatch,
      persist: async () => { await sleep(5); },
    });
    expect(state.phase).toBe('idle');
    expect(calls).toBe(1);
  });

  it('waits while paused and resumes when unpaused', async () => {
    const stateFile = `/tmp/crawl-pause-${Date.now()}.json`;
    const started = Date.now();
    let pauseWritten = false;
    const crawlBatch = async (items: Array<{ lemma: string }>) => {
      if (!pauseWritten) {
        pauseWritten = true;
        await writeJobState({ ...(await readJobState(stateFile)), phase: 'paused' }, stateFile);
        setTimeout(async () => {
          await writeJobState({ ...(await readJobState(stateFile)), phase: 'running' }, stateFile);
        }, 450);
      }
      return items.map((item) => ({ item, ok: true, extracted: { pos: 'verb', ipa: [], senses: [] } }));
    };
    const state = await runCrawlJob({
      queue: [
        { id: 'a', lemma: 'a', cefr: 'B2', url: 'u' },
        { id: 'b', lemma: 'b', cefr: 'B1', url: 'u' },
      ],
      records: new Map(), fileUrl: '/tmp/lc.json', stateFile, catalogueTotal: 2, concurrency: 1, delayMs: 0, crawlBatch,
      persist: async () => undefined,
    });
    expect(state.phase).toBe('finished');
    expect(Date.now() - started).toBeGreaterThan(400);
  });

  it('persists lemma and cefr onto records for ok and failed items', async () => {
    const stateFile = `/tmp/crawl-persist-${Date.now()}.json`;
    const records = new Map();
    const crawlBatch = async (items: Array<{ lemma: string; cefr: string }>) => items.map((item, i) => ({
      item,
      ok: i % 2 === 0,
      extracted: { pos: 'verb', ipa: [], senses: [{ def: 'd', cefr: item.cefr, examples: [] }] },
      error: 'x',
    }));
    const state = await runCrawlJob({
      queue: [
        { id: 'a', lemma: 'accept', cefr: 'B2', url: 'u1' },
        { id: 'b', lemma: 'ability', cefr: 'B1', url: 'u2' },
      ],
      records, fileUrl: '/tmp/lc.json', stateFile, catalogueTotal: 2, concurrency: 2, delayMs: 0, crawlBatch,
      persist: async () => undefined,
    });
    expect(state.phase).toBe('finished');
    expect(records.get('a')).toMatchObject({ id: 'a', lemma: 'accept', cefr: 'B2', status: 'cambridge-ready' });
    expect(records.get('b')).toMatchObject({ id: 'b', lemma: 'ability', cefr: 'B1', status: 'cambridge-error' });
  });

  it('breaks out of the loop promptly when its abort signal fires', async () => {
    const stateFile = `/tmp/crawl-abort-${Date.now()}.json`;
    const controller = new AbortController();
    let calls = 0;
    const crawlBatch = async (items: Array<{ lemma: string }>, concurrency: number, signal?: AbortSignal) => {
      calls += 1;
      controller.abort();
      signal?.addEventListener('abort', () => undefined, { once: true });
      return items.map((item) => ({ item, ok: false, error: 'x' }));
    };
    const state = await runCrawlJob({
      queue: [
        { id: 'a', lemma: 'a', cefr: 'B2', url: 'u' },
        { id: 'b', lemma: 'b', cefr: 'B1', url: 'u' },
        { id: 'c', lemma: 'c', cefr: 'A2', url: 'u' },
      ],
      records: new Map(), fileUrl: '/tmp/lc.json', stateFile, catalogueTotal: 3, concurrency: 1, delayMs: 0, crawlBatch,
      persist: async () => undefined,
      signal: controller.signal,
    });
    expect(calls).toBe(1);
    expect(state.phase).toBe('idle');
  });
});