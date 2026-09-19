import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { PlaywrightCrawler } from 'crawlee';
import { firefox } from 'playwright';
import { launchOptions } from 'camoufox-js';
import { readJobState, writeJobState, startOf, pushLog } from './cambridge-crawl-state.mjs';

const LEVEL = /^(A1|A2|B1|B2|C1|C2)$/;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const normIpa = (value = '') => (value.trim() ? `/${value.trim()}/` : null);

export const PAGE_EXTRACTOR = `() => {
  const LEVEL = /^(A1|A2|B1|B2|C1|C2)$/;
  const senses = [];
  for (const entry of document.querySelectorAll('.entry-body')) {
    const headerPos = entry.querySelector('.pos-header .pos')?.innerText?.trim() ?? '';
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
      });
    }
  }
  if (!senses.length) return null;
  return {
    headword: document.querySelector('.headword')?.innerText?.trim() ?? '',
    pos: senses[0].pos,
    ipa: [...document.querySelectorAll('.pron .ipa')].slice(0, 2).map((el) => el.innerText.trim()),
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
    });
  }
  const examples = senses.flatMap((sense) => sense.examples ?? []).slice(0, 5);
  return {
    url: item.url,
    ipa: extracted?.ipa?.length >= 2 ? { uk: normIpa(extracted.ipa[0]), us: normIpa(extracted.ipa[1]) } : null,
    entries,
    examples,
    fetchedAt: new Date().toISOString(),
  };
}

export async function defaultCrawlBatch(items, concurrency, signal) {
  if (!items.length) return [];
  const results = new Map(items.map((item) => [item.lemma, { item, ok: false, error: 'no result' }]));
  const crawler = new PlaywrightCrawler({
    maxConcurrency: concurrency,
    maxRequestsPerCrawl: items.length,
    maxRequestRetries: 3,
    navigationTimeoutSecs: 50,
    requestHandlerTimeoutSecs: 90,
    retryOnBlocked: false,
    sessionPoolOptions: { blockedStatusCodes: [] },
    browserPoolOptions: { useFingerprints: false },
    launchContext: {
      launcher: firefox,
      launchOptions: await launchOptions({ headless: true, os: 'macos', screen: { width: 1440, height: 900 }, humanize: true }),
    },
    requestHandler: async (ctx) => {
      const lemma = ctx.request.label;
      await ctx.handleCloudflareChallenge();
      let extracted = null;
      for (let attempt = 0; attempt < 12; attempt += 1) {
        if ((await ctx.page.locator('.entry-body').count()) > 0) break;
        const body = await ctx.page.evaluate(() => (document.body?.innerText ?? '').slice(0, 400));
        if (/security verification|Just a moment|Verify you are human/i.test(body)) await ctx.page.waitForTimeout(2500);
        else await ctx.page.waitForTimeout(1500);
      }
      extracted = await ctx.page.evaluate(`(${PAGE_EXTRACTOR})()`).catch(() => null);
      results.set(lemma, { item: { lemma }, ok: Boolean(extracted), extracted, error: extracted ? undefined : `empty entry for ${lemma}` });
    },
    failedRequestHandler: async ({ request, error }) => {
      results.set(request.label, { item: { lemma: request.label }, ok: false, error: String(error).slice(0, 200) });
    },
  });
  const run = crawler.run(items.map((item) => ({ url: item.url, label: item.lemma }))).catch(() => undefined);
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