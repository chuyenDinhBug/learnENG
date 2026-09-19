import { describe, expect, it, vi } from 'vitest';
import { runCrawlJob, shapeGd1, PAGE_EXTRACTOR } from '../../scripts/cambridge-crawl-job.mjs';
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

  it('labels each entry with its own part of speech for multi-POS pages', () => {
    const record = shapeGd1({ lemma: 'search', url: 'u' }, {
      pos: 'noun',
      ipa: ['sɜːtʃ', 'sɝːtʃ'],
      senses: [
        { pos: 'noun', def: 'an attempt to find somebody/something', cefr: 'B1', examples: ['a house search'] },
        { pos: 'verb', def: 'to try to find information by looking', cefr: 'B2', examples: ['They searched everywhere.'] },
      ],
    });
    expect(record.entries).toHaveLength(2);
    expect(record.entries[0]).toMatchObject({ id: 1, pos: 'noun', def: 'an attempt to find somebody/something', cefr: 'B1' });
    expect(record.entries[1]).toMatchObject({ id: 2, pos: 'verb', def: 'to try to find information by looking', cefr: 'B2' });
    expect(record.entries.map((entry) => entry.pos)).toEqual(['noun', 'verb']);
  });

  it('falls back to the page pos for senses without their own pos', () => {
    const record = shapeGd1({ lemma: 'x', url: 'u' }, { pos: 'verb', ipa: [], senses: [{ def: 'legacy sense', examples: [] }] });
    expect(record.entries[0].pos).toBe('verb');
  });

  it('dedupes identical UK/US twin senses within the same part of speech', () => {
    const record = shapeGd1({ lemma: 'plant', url: 'u' }, {
      pos: 'verb',
      ipa: ['plɑːnt', 'plænt'],
      senses: [
        { pos: 'verb', def: 'to put something or someone in a position secretly, especially in order to deceive someone:', cefr: 'B2', examples: ['be planted on She insisted the drugs had been planted on her.'] },
        { pos: 'verb', def: 'to put something or someone in a position secretly, especially in order to deceive someone:', cefr: null, examples: [] },
        { pos: 'verb', def: 'to put a plant into the ground so that it will grow:', cefr: 'B1', examples: ['We planted trees.'] },
        { pos: 'noun', def: 'to put a plant into the ground so that it will grow:', cefr: 'B1', examples: ['We planted trees.'] },
      ],
    });
    expect(record.entries).toHaveLength(3);
    expect(record.entries[0]).toMatchObject({ id: 1, pos: 'verb', def: 'to put something or someone in a position secretly, especially in order to deceive someone:', cefr: 'B2' });
    expect(record.entries[1]).toMatchObject({ id: 2, pos: 'verb', cefr: 'B1' });
    expect(record.entries[2]).toMatchObject({ id: 3, pos: 'noun', cefr: 'B1' });
  });

  it('extracts sense rows from every entry-body block with its own pos', () => {
    const node = (text: string | null) => ({ innerText: text ?? '' });
    const EXAMPLES = [{ innerText: 'ex1' }, { innerText: 'ex2' }];
    const prGroup = (pos: string | null, defs: Array<{ def: string; cefr: string | null }>) => ({
      querySelector: (sel: string) => (sel === '.pos' ? (pos ? node(pos) : null) : null),
    });
    const makeBlock = (headerPos: string, groups: Array<{ prPos: string | null; defs: Array<{ def: string; cefr: string | null }> }>) => {
      const blocks = groups.flatMap((group) => group.defs.map((d) => {
        const pr = prGroup(group.prPos, []);
        const block = {
          querySelector: (sel: string) => (sel === '.def' ? node(d.def) : null),
          querySelectorAll: (sel: string) => (sel === '.examp' ? EXAMPLES : sel === '.ddef-info, .epp-xref' ? [node(d.cefr)] : []),
          closest: () => pr,
        };
        return block;
      }));
      return {
        querySelector: (sel: string) => (sel === '.pos-header .pos' ? node(headerPos) : null),
        querySelectorAll: (sel: string) => (sel === '.ddef_block' ? blocks : []),
      };
    };
    const blocks = [
      makeBlock('noun', [
        { prPos: 'noun', defs: [{ def: 'a living thing that grows in earth', cefr: 'A1' }] },
        { prPos: 'verb', defs: [{ def: 'to put a plant into the ground', cefr: 'B1' }] },
      ]),
      makeBlock('verb', [{ prPos: null, defs: [{ def: 'a factory where goods are made', cefr: 'B2' }] }]),
    ];
    const fakeDocument = {
      querySelectorAll: (sel: string) => (sel === '.entry-body' ? blocks : sel === '.pron .ipa' ? [] : []),
      querySelector: (sel: string) => (sel === '.headword' ? node('plant') : null),
    };
    const fn = new (Function as unknown as { constructor: new (body: string) => (...args: unknown[]) => unknown }).constructor(`return (${PAGE_EXTRACTOR});`)() as () => { pos: string; senses: Array<{ pos: string; def: string; cefr: string }> };
    (globalThis as Record<string, unknown>).document = fakeDocument;
    try {
      const result = fn();
      expect(result).not.toBeNull();
      expect(result?.senses).toHaveLength(3);
      expect(result?.senses[0]).toMatchObject({ pos: 'noun', def: 'a living thing that grows in earth', cefr: 'A1' });
      expect(result?.senses[1]).toMatchObject({ pos: 'verb', def: 'to put a plant into the ground', cefr: 'B1' });
      expect(result?.senses[2]).toMatchObject({ pos: 'verb', def: 'a factory where goods are made', cefr: 'B2' });
    } finally {
      delete (globalThis as Record<string, unknown>).document;
    }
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