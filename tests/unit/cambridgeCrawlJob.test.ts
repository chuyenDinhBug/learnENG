import { describe, expect, it, vi } from 'vitest';
import { runCrawlJob, runWholeQueue, shapeGd1, PAGE_EXTRACTOR } from '../../scripts/cambridge-crawl-job.mjs';
import { readJobState, writeJobState } from '../../scripts/cambridge-crawl-state.mjs';

vi.mock('crawlee', () => ({ PlaywrightCrawler: vi.fn(), Configuration: class Configuration { constructor(options = {}) { Object.assign(this, options); } get(key) { return this[key]; } } }));
vi.mock('playwright', () => ({ firefox: {} }));
vi.mock('camoufox-js', () => ({ launchOptions: vi.fn(async () => ({})) }));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('shapeGd1', () => {
  const extracted = {
    headword: 'abandon',
    pos: 'verb',
    ipa: { uk: 'əˈbæn.dən', us: 'əˈbæn.dən' },
    audio: { uk: '/media/english/uk_pron/a/aba/aband/abandon_uk.mp3', us: '/media/english/us_pron/a/aba/aband/abandon_us.mp3' },
    senses: [
      { pos: 'verb', def: 'to leave a place, thing, or person, usually for ever:', cefr: 'B2', examples: ['We had to abandon the car.'], ipa: { uk: 'əˈbæn.dən', us: 'əˈbæn.dən' }, audio: { uk: '/media/english/uk_pron/a/aba/aband/abandon_uk.mp3', us: '/media/english/us_pron/a/aba/aband/abandon_us.mp3' } },
      { pos: 'verb', def: 'to stop doing an activity before you have finished it:', cefr: 'B2', examples: ['The game was abandoned.'], ipa: { uk: 'əˈbæn.dən', us: 'əˈbæn.dən' }, audio: { uk: '/media/english/uk_pron/a/aba/aband/abandon_uk.mp3', us: '/media/english/us_pron/a/aba/aband/abandon_us.mp3' } },
    ],
  };

  it('wraps ipa in slashes and keeps old plus new schema fields', () => {
    const record = shapeGd1({ lemma: 'abandon', url: 'https://dictionary.cambridge.org/dictionary/english/abandon' }, extracted);
    expect(record.ipa).toEqual({ uk: '/əˈbæn.dən/', us: '/əˈbæn.dən/' });
    expect(record.audio).toEqual({ uk: '/media/english/uk_pron/a/aba/aband/abandon_uk.mp3', us: '/media/english/us_pron/a/aba/aband/abandon_us.mp3' });
    expect(record.examples).toContain('We had to abandon the car.');
    expect(record.entries).toHaveLength(2);
    expect(record.entries[0]).toMatchObject({ id: 1, pos: 'verb', cefr: 'B2', def: 'to leave a place, thing, or person, usually for ever:', ipa: { uk: 'əˈbæn.dən', us: 'əˈbæn.dən' }, audio: { uk: '/media/english/uk_pron/a/aba/aband/abandon_uk.mp3', us: '/media/english/us_pron/a/aba/aband/abandon_us.mp3' } });
  });

  it('returns null ipa when missing', () => {
    const record = shapeGd1({ lemma: 'x', url: 'u' }, { ...extracted, ipa: null, audio: null, senses: [] });
    expect(record.ipa).toBeNull();
    expect(record.audio).toBeNull();
  });

  it('folds empty senses into empty entries, null ipa and empty examples', () => {
    const record = shapeGd1({ lemma: 'x', url: 'u' }, { ipa: null, audio: null, senses: [] });
    expect(record.entries).toEqual([]);
    expect(record.ipa).toBeNull();
    expect(record.examples).toEqual([]);
  });

  it('labels each entry with its own ipa, audio and part of speech for multi-POS pages', () => {
    const record = shapeGd1({ lemma: 'search', url: 'u' }, {
      pos: 'noun',
      ipa: { uk: 'sɜːtʃ', us: 'sɝːtʃ' },
      audio: { uk: '/media/english/uk_pron/u/uks/uksea/uksear_002.mp3', us: '/media/english/us_pron/s/sea/searc/search.mp3' },
      senses: [
        { pos: 'noun', def: 'an attempt to find somebody/something', cefr: 'B1', examples: ['a house search'], ipa: { uk: 'sɜːtʃ', us: 'sɝːtʃ' }, audio: { uk: '/media/english/uk_pron/u/uks/uksea/uksear_002.mp3', us: '/media/english/us_pron/s/sea/searc/search.mp3' } },
        { pos: 'verb', def: 'to try to find information by looking', cefr: 'B2', examples: ['They searched everywhere.'], ipa: { uk: 'sɜːtʃ', us: 'sɝːtʃ' }, audio: { uk: '/media/english/uk_pron/u/uks/uksea/uksear_002.mp3', us: '/media/english/us_pron/s/sea/searc/search.mp3' } },
      ],
    });
    expect(record.entries).toHaveLength(2);
    expect(record.entries[0]).toMatchObject({ id: 1, pos: 'noun', def: 'an attempt to find somebody/something', cefr: 'B1', ipa: { uk: 'sɜːtʃ', us: 'sɝːtʃ' }, audio: { uk: '/media/english/uk_pron/u/uks/uksea/uksear_002.mp3', us: '/media/english/us_pron/s/sea/searc/search.mp3' } });
    expect(record.entries[1]).toMatchObject({ id: 2, pos: 'verb', def: 'to try to find information by looking', cefr: 'B2', ipa: { uk: 'sɜːtʃ', us: 'sɝːtʃ' } });
    expect(record.entries.map((entry) => entry.pos)).toEqual(['noun', 'verb']);
  });

  it('falls back to the page pos for senses without their own pos', () => {
    const record = shapeGd1({ lemma: 'x', url: 'u' }, { pos: 'verb', ipa: null, senses: [{ def: 'legacy sense', examples: [] }] });
    expect(record.entries[0].pos).toBe('verb');
    expect(record.entries[0].ipa).toBeNull();
    expect(record.entries[0].audio).toBeNull();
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

  it('extracts uk and us ipa plus audio mp3 per entry-body and attaches to senses', () => {
    const node = (text: string | null) => ({ innerText: text ?? '' });
    const dpronI = (accent: 'uk' | 'us', ipa: string) => ({
      className: `${accent} dpron-i `,
      classList: { contains: (cls: string) => cls === accent },
      querySelector: (sel: string) => {
        if (sel === '.ipa') return node(ipa);
        if (sel === 'audio source[src$=".mp3"]') return { getAttribute: () => (accent === 'uk' ? '/media/english/uk_pron/u/uks/uksea/uksear_002.mp3' : '/media/english/us_pron/s/sea/searc/search.mp3') };
        return null;
      },
    });
    const block = {
      closest: () => ({
        querySelector: (sel: string) => (sel === '.pos' ? node('verb') : null),
      }),
    };
    const makeBlock = (headerPos: string) => ({
      querySelector: (sel: string) => (sel === '.pos-header .pos' ? node(headerPos) : null),
      querySelectorAll: (sel: string) => {
        if (sel === '.ddef_block') return [{
          querySelector: (sel2: string) => (sel2 === '.def' ? node('a verb sense') : null),
          querySelectorAll: (sel2: string) => (sel2 === '.examp' ? [] : sel2 === '.ddef-info, .epp-xref' ? [node('B2')] : []),
          closest: block.closest,
        }];
        if (sel === '.dpron-i') return [dpronI('uk', 'sɜːtʃ'), dpronI('us', 'sɝːtʃ')];
        return [];
      },
    });
    const fakeDocument = {
      location: { href: 'https://dictionary.cambridge.org/dictionary/english/search' },
      querySelectorAll: (sel: string) => (sel === '.entry-body' ? [makeBlock('verb')] : sel === '.pron .ipa' ? [] : []),
      querySelector: (sel: string) => (sel === '.headword' ? node('search') : null),
    };
    const fn = new (Function as unknown as { constructor: new (body: string) => (...args: unknown[]) => unknown }).constructor(`return (${PAGE_EXTRACTOR});`)() as () => { senses: Array<{ pos: string; def: string; ipa: { uk: string; us: string }; audio: { uk: string; us: string } }> };
    (globalThis as Record<string, unknown>).document = fakeDocument;
    try {
      const result = fn();
      expect(result).not.toBeNull();
      expect(result?.senses?.[0]).toMatchObject({
        pos: 'verb',
        def: 'a verb sense',
        ipa: { uk: 'sɜːtʃ', us: 'sɝːtʃ' },
        audio: { uk: 'https://dictionary.cambridge.org/media/english/uk_pron/u/uks/uksea/uksear_002.mp3', us: 'https://dictionary.cambridge.org/media/english/us_pron/s/sea/searc/search.mp3' },
      });
    } finally {
      delete (globalThis as Record<string, unknown>).document;
    }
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

describe('defaultCrawlBatch', () => {
  it('navigates with waitUntil domcontentloaded so heavy pages do not hit the load-timeout path', async () => {
    const { buildCrawler } = await import('../../scripts/cambridge-crawl-job.mjs');
    const { PlaywrightCrawler } = await import('crawlee');
    let capturedOptions: Record<string, unknown> = {};
    vi.mocked(PlaywrightCrawler).mockImplementationOnce(function CrawlerMock(this: any, options: Record<string, unknown>) {
      capturedOptions = options;
      this.run = vi.fn(async () => undefined);
      this.autoscaledPool = { abort: vi.fn(), pause: vi.fn(), resume: vi.fn() };
    } as never);
    const crawler: any = await buildCrawler({ concurrency: 1, maxRequests: 1, requestHandler: async () => undefined, failedRequestHandler: async () => undefined });
    const hooks = capturedOptions.preNavigationHooks as Array<(ctx: any, opts: any) => any>;
    expect(hooks).toBeDefined();
    const gotoOptions: Record<string, string> = {};
    await hooks[0]({}, gotoOptions);
    expect(gotoOptions.waitUntil).toBe('domcontentloaded');
    expect(crawler.run).toBeDefined();
  });

  it('surfaces the crawler error instead of leaving the no-result placeholder when the browser fails to start', async () => {
    const { defaultCrawlBatch } = await import('../../scripts/cambridge-crawl-job.mjs');
    const { PlaywrightCrawler } = await import('crawlee');
    vi.mocked(PlaywrightCrawler).mockImplementationOnce(function CrawlerMock() {
      this.run = vi.fn(async () => { throw new Error('browser launch failed'); });
    } as never);
    const results = await defaultCrawlBatch([{ lemma: 'executive', url: 'u' }], 1);
    expect(results).toHaveLength(1);
    expect(results[0].ok).toBe(false);
    expect(results[0].error).toContain('browser launch failed');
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

describe('runWholeQueue', () => {
  type CrawlerOpts = {
    concurrency: number;
    maxRequests: number;
    requestHandler: (ctx: unknown) => Promise<void>;
    failedRequestHandler: (input: { request: { label: string }; error: unknown }) => Promise<void>;
  };

  const queueOf = (lemmas: string[]) => lemmas.map((lemma, i) => ({ id: `id-${i}`, lemma, cefr: 'B2', url: `https://dictionary.cambridge.org/dictionary/english/${lemma}` }));

  const extractedFixture = () => ({
    headword: 'accept',
    pos: 'verb',
    ipa: null,
    audio: null,
    senses: [{ pos: 'verb', def: 'to agree to take something', cefr: 'B2', examples: ['We accepted.'], ipa: null, audio: null }],
  });

  const fakePage = (opts: { extracted: unknown; throws: boolean }) => ({
    locator: () => {
      if (opts.throws) throw new Error('page evaluate failed');
      return { count: async () => 1 };
    },
    evaluate: async () => opts.extracted,
    waitForTimeout: async () => undefined,
  });

  const makeFakeCrawler = (opts: CrawlerOpts, pageOpts: { extracted: unknown; throws: boolean }, perItemDelay = 0) => {
    const state = { aborted: false };
    const autoscaledPool = {
      pause: vi.fn(async () => undefined),
      resume: vi.fn(() => undefined),
      abort: vi.fn(async () => { state.aborted = true; }),
    };
    const ctx = (label: string) => ({
      request: { label },
      handleCloudflareChallenge: vi.fn(async () => undefined),
      page: fakePage(pageOpts),
    });
    const crawler = {
      autoscaledPool,
      run: vi.fn(async (items: Array<{ label: string }>) => {
        for (const item of items) {
          if (state.aborted) return;
          if (perItemDelay > 0) await sleep(perItemDelay);
          if (state.aborted) return;
          try {
            await opts.requestHandler(ctx(item.label));
          } catch (error) {
            await opts.failedRequestHandler({ request: item, error });
          }
        }
      }),
    };
    return crawler;
  };

  it('reuses one crawler for the whole queue instead of one per batch and records ok items', async () => {
    const queue = queueOf(['accept', 'ability', 'airport', 'apple', 'banana', 'book']);
    const crawlerFactory = vi.fn((opts: CrawlerOpts) => makeFakeCrawler(opts, { extracted: extractedFixture(), throws: false }, 5));
    const persist = vi.fn(async () => undefined);
    const records = new Map();
    const state = await runWholeQueue({
      queue, records, fileUrl: '/tmp/lc.json', stateFile: `/tmp/wq-${Date.now()}.json`,
      catalogueTotal: queue.length, concurrency: 2, delayMs: 0, persist, crawlerFactory, statePollIntervalMs: 5,
    });
    expect(crawlerFactory).toHaveBeenCalledTimes(1);
    expect(crawlerFactory).toHaveBeenCalledWith(expect.objectContaining({ concurrency: 2, maxRequests: 6 }));
    const { run } = crawlerFactory.mock.results[0].value;
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0][0]).toHaveLength(6);
    expect(state.phase).toBe('finished');
    expect(state.counters).toEqual({ done: 6, failed: 0 });
    for (const item of queue) {
      expect(records.get(item.id)).toMatchObject({ id: item.id, lemma: item.lemma, cefr: 'B2', status: 'cambridge-ready' });
    }
  });

  it('defaults to concurrency 5 passed into the single crawler', async () => {
    const queue = queueOf(['accept', 'ability']);
    const crawlerFactory = vi.fn((opts: CrawlerOpts) => makeFakeCrawler(opts, { extracted: extractedFixture(), throws: false }));
    const records = new Map();
    await runWholeQueue({ queue, records, fileUrl: '/tmp/lc.json', stateFile: `/tmp/wq-df-${Date.now()}.json`, catalogueTotal: 2, delayMs: 0, persist: async () => undefined, crawlerFactory });
    expect(crawlerFactory).toHaveBeenCalledWith(expect.objectContaining({ concurrency: 5, maxRequests: 2 }));
  });

  it('marks items failed and logs them when the page yields no content', async () => {
    const queue = queueOf(['accept']);
    const crawlerFactory = vi.fn((opts: CrawlerOpts) => makeFakeCrawler(opts, { extracted: null, throws: false }));
    const records = new Map();
    const state = await runWholeQueue({ queue, records, fileUrl: '/tmp/lc.json', stateFile: `/tmp/wq-e-${Date.now()}.json`, catalogueTotal: 1, delayMs: 0, persist: async () => undefined, crawlerFactory });
    expect(records.get(queue[0].id)).toMatchObject({ status: 'cambridge-error' });
    expect(records.get(queue[0].id).error as string).toContain('empty entry');
    expect(state.counters.failed).toBe(1);
    expect(state.log[0].ok).toBe(false);
  });

  it('records errors through the failed handler when extraction throws', async () => {
    const queue = queueOf(['accept']);
    const crawlerFactory = vi.fn((opts: CrawlerOpts) => makeFakeCrawler(opts, { extracted: null, throws: true }));
    const records = new Map();
    await runWholeQueue({ queue, records, fileUrl: '/tmp/lc.json', stateFile: `/tmp/wq-f-${Date.now()}.json`, catalogueTotal: 1, delayMs: 0, persist: async () => undefined, crawlerFactory });
    expect(records.get(queue[0].id)).toMatchObject({ status: 'cambridge-error' });
    expect(records.get(queue[0].id).error as string).toContain('page evaluate failed');
  });

  it('marks every remaining item failed when the browser fails to launch', async () => {
    const queue = queueOf(['accept', 'ability']);
    const crawlerFactory = vi.fn(() => ({
      autoscaledPool: { pause: vi.fn(async () => undefined), resume: vi.fn(() => undefined), abort: vi.fn(async () => undefined) },
      run: vi.fn(async () => { throw new Error('browser launch failed'); }),
    }));
    const records = new Map();
    const state = await runWholeQueue({ queue, records, fileUrl: '/tmp/lc.json', stateFile: `/tmp/wq-l-${Date.now()}.json`, catalogueTotal: 2, delayMs: 0, persist: async () => undefined, crawlerFactory, statePollIntervalMs: 5 });
    expect(crawlerFactory).toHaveBeenCalledTimes(1);
    for (const item of queue) {
      expect(records.get(item.id)).toMatchObject({ status: 'cambridge-error' });
      expect(records.get(item.id).error as string).toContain('browser launch failed');
    }
    expect(state.phase).toBe('finished');
    expect(state.counters.failed).toBe(2);
  });

  it('stops promptly and ends idle when the state file says stopping', async () => {
    const stateFile = `/tmp/wq-stop-${Date.now()}.json`;
    const queue = queueOf(['accept', 'ability', 'airport']);
    const crawlerFactory = vi.fn((opts: CrawlerOpts) => makeFakeCrawler(opts, { extracted: extractedFixture(), throws: false }, 300));
    const records = new Map();
    const runPromise = runWholeQueue({ queue, records, fileUrl: '/tmp/lc.json', stateFile, catalogueTotal: 3, delayMs: 0, persist: async () => undefined, crawlerFactory, statePollIntervalMs: 5 });
    const timer = setTimeout(async () => {
      await writeJobState({ ...(await readJobState(stateFile)), phase: 'stopping' }, stateFile);
    }, 15);
    const state = await runPromise;
    clearTimeout(timer);
    expect(crawlerFactory.mock.results[0].value.autoscaledPool.abort).toHaveBeenCalled();
    expect(state.phase).toBe('idle');
    expect(records.size).toBe(0);
  });

  it('aborts the pool when the crawl abort signal fires', async () => {
    const stateFile = `/tmp/wq-abs-${Date.now()}.json`;
    const controller = new AbortController();
    const queue = queueOf(['accept', 'ability']);
    const crawlerFactory = vi.fn((opts: CrawlerOpts) => makeFakeCrawler(opts, { extracted: extractedFixture(), throws: false }, 300));
    const records = new Map();
    const runPromise = runWholeQueue({ queue, records, fileUrl: '/tmp/lc.json', stateFile, catalogueTotal: 2, delayMs: 0, persist: async () => undefined, crawlerFactory, signal: controller.signal, statePollIntervalMs: 5 });
    const timer = setTimeout(() => controller.abort(), 20);
    const state = await runPromise;
    clearTimeout(timer);
    expect(crawlerFactory.mock.results[0].value.autoscaledPool.abort).toHaveBeenCalled();
    expect(state.phase).toBe('idle');
  });

  it('persists mid-run every N items and once at the end', async () => {
    const queue = queueOf(['accept', 'ability', 'airport', 'apple']);
    const crawlerFactory = vi.fn((opts: CrawlerOpts) => makeFakeCrawler(opts, { extracted: extractedFixture(), throws: false }));
    const persist = vi.fn(async () => undefined);
    const state = await runWholeQueue({ queue, records: new Map(), fileUrl: '/tmp/lc.json', stateFile: `/tmp/wq-p-${Date.now()}.json`, catalogueTotal: 4, delayMs: 0, persist, crawlerFactory, persistEvery: 1 });
    expect(persist).toHaveBeenCalled();
    expect(state.phase).toBe('finished');
    expect(state.counters).toEqual({ done: 4, failed: 0 });
  });
});