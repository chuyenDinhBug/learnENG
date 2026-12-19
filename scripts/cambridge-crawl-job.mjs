import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { PlaywrightCrawler, Configuration } from 'crawlee';
import { firefox } from 'playwright';
import { launchOptions } from 'camoufox-js';
import { readJobState, writeJobState, startOf, pushLog } from './cambridge-crawl-state.mjs';

const LEVEL = /^(A1|A2|B1|B2|C1|C2)$/;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const normIpa = (value = '') => (value.trim() ? `/${value.trim()}/` : null);

async function extractEntry(ctx) {
  await ctx.handleCloudflareChallenge();
  let extracted = null;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    if ((await ctx.page.locator('.entry-body').count()) > 0) break;
    const body = await ctx.page.evaluate(() => (document.body?.innerText ?? '').slice(0, 400));
    if (/security verification|Just a moment|Verify you are human/i.test(body)) await ctx.page.waitForTimeout(2500);
    else await ctx.page.waitForTimeout(1500);
  }
  return ctx.page.evaluate(`(${PAGE_EXTRACTOR})()`).catch(() => null);
}

export async function buildCrawler({ concurrency, maxRequests, requestHandler, failedRequestHandler }) {
  // Crawlee mặc định chỉ dùng 25% RAM hệ thống (availableMemoryRatio 0.25),
  // gây auto-throttle khi concurrency cao. 0.5 → budget ~8GB (máy 16GB),
  // đủ cho burst ~4GB, vẫn để lại ~8GB cho app/Chrome/hệ thống.
  const config = new Configuration({ availableMemoryRatio: 0.5 });
  return new PlaywrightCrawler({
    maxConcurrency: concurrency,
    maxRequestsPerCrawl: maxRequests,
    maxRequestRetries: 3,
    navigationTimeoutSecs: 50,
    requestHandlerTimeoutSecs: 60,
    // Không chờ 'load' (chờ hết mọi asset ngoài — ads/analytics kẹt làm goto timeout 50s
    // dù nội dung đã có). 'domcontentloaded' gần như luôn xong vài giây; extractEntry
    // đã tự poll '.entry-body' sau đó nên render trễ vẫn được bắt.
    preNavigationHooks: [
      (_ctx, gotoOptions) => {
        gotoOptions.waitUntil = 'domcontentloaded';
      },
    ],
    retryOnBlocked: false,
    sessionPoolOptions: { blockedStatusCodes: [] },
    browserPoolOptions: { useFingerprints: false, retireBrowserAfterPageCount: 30 },
    launchContext: {
      launcher: firefox,
      launchOptions: await launchOptions({ headless: true, os: 'macos', screen: { width: 1440, height: 900 }, humanize: true }),
    },
    requestHandler,
    failedRequestHandler,
  }, config);
}

export const PAGE_EXTRACTOR = `() => {
  const LEVEL = /^(A1|A2|B1|B2|C1|C2)$/;
  const senses = [];
  for (const entry of document.querySelectorAll('.entry-body')) {
    const headerPos = entry.querySelector('.pos-header .pos')?.innerText?.trim() ?? '';
    // Cụm phát âm: mỗi sense row lặp lại module UK rồi US (.uk/.us dpron-i),
    // mỗi module chứa .ipa + audio mp3 (đường dẫn chứa uk_pron/us_pron).
    const found = {};
    for (const module of entry.querySelectorAll('.dpron-i')) {
      const accent = module.classList.contains('us') ? 'us' : 'uk';
      if (found[accent]) continue;
      const ipa = module.querySelector('.ipa')?.innerText?.trim() ?? '';
      const rawAudio = module.querySelector('audio source[src$=".mp3"]')?.getAttribute('src') ?? '';
      const audio = rawAudio ? new URL(rawAudio, document.location.href || 'https://dictionary.cambridge.org').href : '';
      if (ipa) found[accent] = { ipa, audio };
    }
    for (const block of entry.querySelectorAll('.ddef_block')) {
      const def = block.querySelector('.def')?.innerText?.trim() ?? '';
      if (!def) continue;
      // POS theo từng sense (body có thể gộp noun+verb); fallback về POS của block.
      const prEl = block.closest('.pr');
      const pos = prEl?.querySelector('.pos')?.innerText?.trim() || headerPos;
      senses.push({
        pos,
        def,
        cefr: [...block.querySelectorAll('.ddef-info, .epp-xref')].map((el) => el.innerText.trim()).find((text) => LEVEL.test(text)) ?? null,
        examples: [...block.querySelectorAll('.examp')].slice(0, 3).map((el) => el.innerText.replace(/\\s+/g, ' ').trim()),
        ipa: found.uk?.ipa && found.us?.ipa ? { uk: found.uk.ipa, us: found.us.ipa } : null,
        audio: found.uk?.audio && found.us?.audio ? { uk: found.uk.audio, us: found.us.audio } : null,
      });
    }
  }
  if (!senses.length) return null;
  return {
    headword: document.querySelector('.headword')?.innerText?.trim() ?? '',
    pos: senses[0].pos,
    ipa: senses[0].ipa,
    audio: senses[0].audio,
    senses,
  };
}`;

export function shapeGd1(item, extracted) {
  const senses = Array.isArray(extracted?.senses) ? extracted.senses : [];
  const seen = new Set();
  const entries = [];
  for (const sense of senses) {
    const def = sense.def ?? '';
    const key = `${sense.pos ?? ''}|${def.trim().toLowerCase().replace(/:$/, '')}`;
    if (seen.has(key)) continue; // lọc cặp UK/US trùng 100% trong cùng từ loại
    seen.add(key);
    entries.push({
      id: entries.length + 1,
      pos: sense.pos ?? extracted.pos ?? '',
      def,
      cefr: sense.cefr ?? null,
      examples: sense.examples ?? [],
      ipa: sense.ipa ?? null,
      audio: sense.audio ?? null,
    });
  }
  const examples = senses.flatMap((sense) => sense.examples ?? []).slice(0, 5);
  const firstPron = senses.find((sense) => sense.ipa || sense.audio);
  return {
    url: item.url,
    ipa: firstPron?.ipa?.uk && firstPron?.ipa?.us ? { uk: normIpa(firstPron.ipa.uk), us: normIpa(firstPron.ipa.us) } : null,
    audio: firstPron?.audio?.uk && firstPron?.audio?.us ? { uk: firstPron.audio.uk, us: firstPron.audio.us } : null,
    entries,
    examples,
    fetchedAt: new Date().toISOString(),
  };
}

export async function defaultCrawlBatch(items, concurrency, signal) {
  if (!items.length) return [];
  const results = new Map(items.map((item) => [item.lemma, { item, ok: false, error: 'no result' }]));
  const crawler = await buildCrawler({
    concurrency,
    maxRequests: items.length,
    requestHandler: async (ctx) => {
      const lemma = ctx.request.label;
      const extracted = await extractEntry(ctx);
      results.set(lemma, { item: { lemma }, ok: Boolean(extracted), extracted, error: extracted ? undefined : `empty entry for ${lemma}` });
    },
    failedRequestHandler: async ({ request, error }) => {
      results.set(request.label, { item: { lemma: request.label }, ok: false, error: String(error).slice(0, 200) });
    },
  });
  const run = crawler.run(items.map((item) => ({ url: item.url, label: item.lemma }))).catch((error) => {
    for (const result of results.values()) {
      if (result.error === 'no result') result.error = `crawler failed: ${String(error).slice(0, 200)}`;
    }
  });
  if (signal) {
    // Stop ấn giữa batch: trả ngay kết quả đã có (có thể rỗng), crawler dọn dẹp tự do.
    await Promise.race([
      run,
      new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true })),
    ]);
  } else {
    await run;
  }
  return [...results.values()];
}

export async function runCrawlJob({
  queue, records, fileUrl, stateFile, catalogueTotal,
  concurrency = 2, delayMs = 800,
  crawlBatch = defaultCrawlBatch, persist, signal,
}) {
  let state = startOf(await readJobState(stateFile));
  let aborted = false;
  const counters = { done: 0, failed: 0 };
  await writeJobState(state, stateFile);

  for (let index = 0; index < queue.length; index += concurrency) {
    state = await readJobState(stateFile);
    if (signal?.aborted) { aborted = true; break; }
    while (state.phase === 'paused') {
      if (signal?.aborted) { aborted = true; break; }
      await sleep(300);
      state = await readJobState(stateFile);
    }
    if (aborted) break;
    if (state.phase === 'stopping') break;
    const batch = queue.slice(index, index + concurrency);
    const results = await crawlBatch(batch, concurrency, signal);
    if (signal?.aborted) { aborted = true; break; }
    for (const result of results) {
      const word = queue.find((item) => item.lemma === result.item.lemma) ?? result.item;
      if (result.ok) {
        records.set(word.id, { ...records.get(word.id), id: word.id, lemma: word.lemma, cefr: word.cefr, status: 'cambridge-ready', cambridge: shapeGd1({ lemma: word.lemma, url: word.url }, result.extracted) });
        counters.done += 1;
        pushLog(state, { lemma: word.lemma, cefr: word.cefr, ok: true });
      } else {
        records.set(word.id, { ...records.get(word.id), id: word.id, lemma: word.lemma, cefr: word.cefr, status: 'cambridge-error', error: result.error });
        counters.failed += 1;
        pushLog(state, { lemma: word.lemma, cefr: word.cefr, ok: false, error: result.error });
      }
    }
    state.counters = { ...counters };
    // Nối phase external từ file (plugin /pause, /stop có thể ghi bất cứ lúc nào
    // giữa/cuối batch). Tránh ghi đè phase 'paused'/'stopping' vừa được yêu cầu.
    const external = await readJobState(stateFile);
    if (external.phase === 'paused' || external.phase === 'stopping') state.phase = external.phase;
    if (persist) await persist({ records, state, catalogueTotal });
    else {
      await writeJobState(state, stateFile);
      await (await import('./learning-content-writer.mjs')).writeLearningContent(records, fileUrl);
    }
    state.phase = state.phase === 'stopping' ? 'idle' : index + concurrency >= queue.length ? 'finished' : 'running';
    if (delayMs > 0 && state.phase === 'running') await sleep(delayMs);
    const external2 = await readJobState(stateFile);
    if (external2.phase === 'paused' || external2.phase === 'stopping') state.phase = external2.phase;
    await writeJobState(state, stateFile);
  }

  state.phase = (state.phase === 'stopping' || aborted) ? 'idle' : state.phase === 'paused' ? 'paused' : 'finished';
  state.finishedAt = new Date().toISOString();
  await writeJobState(state, stateFile);
  return state;
}

export function defaultWholeQueueCrawler({ concurrency, maxRequests, requestHandler, failedRequestHandler }) {
  return buildCrawler({ concurrency, maxRequests, requestHandler, failedRequestHandler });
}

export async function runWholeQueue({
  queue, records, fileUrl, stateFile, catalogueTotal,
  concurrency = 5, delayMs = 800,
  crawlerFactory = defaultWholeQueueCrawler, persist, signal,
  statePollIntervalMs = 300, persistEvery = 10,
}) {
  let state = startOf(await readJobState(stateFile));
  const counters = { done: 0, failed: 0 };
  await writeJobState(state, stateFile);

  const processed = new Set();
  let stopped = false;
  let runError = null;

  const applyResult = (lemma, result) => {
    const word = queue.find((item) => item.lemma === lemma) ?? result.item;
    if (result.ok) {
      records.set(word.id, { ...records.get(word.id), id: word.id, lemma: word.lemma, cefr: word.cefr, status: 'cambridge-ready', cambridge: shapeGd1({ lemma: word.lemma, url: word.url }, result.extracted) });
      counters.done += 1;
      pushLog(state, { lemma: word.lemma, cefr: word.cefr, ok: true });
    } else {
      records.set(word.id, { ...records.get(word.id), id: word.id, lemma: word.lemma, cefr: word.cefr, status: 'cambridge-error', error: result.error });
      counters.failed += 1;
      pushLog(state, { lemma: word.lemma, cefr: word.cefr, ok: false, error: result.error });
    }
    processed.add(lemma);
  };

  const writeOut = async (final = false) => {
    state.counters = { ...counters };
    if (persist) await persist({ records, state, catalogueTotal });
    else {
      await writeJobState(state, stateFile);
      await (await import('./learning-content-writer.mjs')).writeLearningContent(records, fileUrl);
    }
    void final;
  };

  let sincePersist = 0;
  const maybePersist = async () => {
    sincePersist += 1;
    if (!stopped && persist && sincePersist % persistEvery === 0) await writeOut();
  };

  const requestHandler = async (ctx) => {
    const lemma = ctx.request.label;
    const extracted = await extractEntry(ctx);
    applyResult(lemma, { item: { lemma }, ok: Boolean(extracted), extracted, error: extracted ? undefined : `empty entry for ${lemma}` });
    await maybePersist();
    if (delayMs > 0 && !stopped) await sleep(delayMs);
  };

  const failedRequestHandler = async ({ request, error }) => {
    applyResult(request.label, { item: { lemma: request.label }, ok: false, error: String(error).slice(0, 200) });
    await maybePersist();
  };

  const crawler = await crawlerFactory({ concurrency, maxRequests: queue.length, requestHandler, failedRequestHandler });

  let runDone = false;
  const runPromise = crawler.run(queue.map((item) => ({ url: item.url, label: item.lemma }))).then(
    () => { runDone = true; },
    (error) => { runError = error; runDone = true; },
  );

  let poolPaused = false;
  const watcher = (async () => {
    while (!runDone && !stopped) {
      const external = await readJobState(stateFile);
      if (external.phase === 'stopping' || signal?.aborted) {
        stopped = true;
        if (crawler.autoscaledPool) await crawler.autoscaledPool.abort().catch(() => undefined);
        break;
      }
      if (external.phase === 'paused' && !poolPaused) {
        poolPaused = true;
        if (crawler.autoscaledPool) await crawler.autoscaledPool.pause().catch(() => undefined);
      } else if (external.phase !== 'paused' && poolPaused) {
        poolPaused = false;
        if (crawler.autoscaledPool) crawler.autoscaledPool.resume();
      }
      await sleep(statePollIntervalMs);
    }
  })();

  await Promise.all([runPromise, watcher]);

  // Browser fail to launch (run rejects while không phải stop chủ động): đánh dấu
  // các từ chưa chạy là lỗi, giống defaultCrawlBatch.
  if (runError && !stopped) {
    for (const item of queue) {
      if (!processed.has(item.lemma)) {
        applyResult(item.lemma, { item, ok: false, error: `crawler failed: ${String(runError).slice(0, 200)}` });
      }
    }
  }

  const external = await readJobState(stateFile);
  state.phase = (stopped || external.phase === 'stopping') ? 'idle' : 'finished';
  state.finishedAt = new Date().toISOString();
  await writeOut(true);
  await writeJobState(state, stateFile);
  return state;
}