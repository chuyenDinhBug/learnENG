import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildCrawlQueue } from './cambridge-crawl-queue.mjs';
import { readJobState, writeJobState, startOf } from './cambridge-crawl-state.mjs';
import { buildGd2Prompt } from './cambridge-gd2-prompt.mjs';
import { writeLearningContent, writeCrawlManifest } from './learning-content-writer.mjs';

const DATA_DIR = path.join(process.cwd(), 'public', 'data');
const CONTENT_FILE = path.join(DATA_DIR, 'learning-content.json');
const MANIFEST_FILE = path.join(DATA_DIR, 'learning-content.manifest.json');
const CATALOGUE_FILE = path.join(DATA_DIR, 'oxford-3000.json');
const STATE_FILE = path.join(process.cwd(), '.cambridge-crawl', 'job-state.json');

const sendJson = (response, statusCode, body) => {
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(body));
};
const readJson = async (request) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  if (Buffer.concat(chunks).length > 4096) throw Object.assign(new Error('LARGE_BODY'), { code: 'LARGE_BODY' });
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
};
const LEVELS = new Set(['A1', 'A2', 'B1', 'B2']);

function validateStartOptions(body) {
  const options = { minLevel: body.minLevel ?? null, limit: body.limit, concurrency: body.concurrency ?? 2, delayMs: body.delayMs ?? 800 };
  if (options.minLevel !== null && !LEVELS.has(options.minLevel)) throw new Error('INVALID_MIN_LEVEL');
  if (![1, 2, 3].includes(Number(options.concurrency))) throw new Error('INVALID_CONCURRENCY');
  if (!Number.isInteger(options.delayMs) || options.delayMs < 250 || options.delayMs > 3000) throw new Error('INVALID_DELAY');
  if (options.limit !== undefined && options.limit !== null && (!Number.isInteger(options.limit) || options.limit <= 0)) throw new Error('INVALID_LIMIT');
  options.limit = options.limit ?? undefined;
  return options;
}

export function cambridgeCrawlPlugin({ loader, runner, promptBuilder, stateFilePath = STATE_FILE } = {}) {
  let state = null;
  let phase = 'idle';
  let counters = { done: 0, failed: 0 };
  let log = [];
  let jobPromise = null;
  let jobAbort = null;
  let queuePending = 0;
  let catalogueTotal = 0;
  let pendingByLevel = { B2: 0, B1: 0, A2: 0, A1: 0 };

  // Response payload thống nhất (đúng CrawlStatus mà client validate — Task 5).
  const buildStatusPayload = () => ({
    phase,
    options: state?.options ?? {},
    counters,
    log,
    queue: Math.max(0, queuePending - counters.done - counters.failed),
    catalogueTotal,
    pendingByLevel,
  });

  const defaultLoader = async () => {
    const catalogue = JSON.parse(await readFile(CATALOGUE_FILE, 'utf8'));
    let existing = [];
    try { existing = JSON.parse(await readFile(CONTENT_FILE, 'utf8')); } catch { /* first run */ }
    const records = new Map(existing.map((record) => [record.id, record]));
    return { catalogue, records, catalogueTotal: catalogue.length };
  };

  // Spawns the crawl in the background (non-blocking); refreshes in-memory phase when it settles.
  const spawn = async (options) => {
    const { catalogue, records, catalogueTotal: total } = await (loader ?? defaultLoader)();
    const queue = buildCrawlQueue({ catalogue, records, minLevel: options.minLevel, limit: options.limit })
      .map((item) => ({ ...item, url: `https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(item.lemma.replace(/[¹²]/g, ''))}` }));
    catalogueTotal = total;
    queuePending = queue.length;
    pendingByLevel = { B2: 0, B1: 0, A2: 0, A1: 0 };
    queue.forEach((item) => { if (item.cefr in pendingByLevel) pendingByLevel[item.cefr] += 1; });
    state = startOf({ ...(await readJobState(stateFilePath)), options, log: [], counters: { done: 0, failed: 0 } });
    counters = { done: 0, failed: 0 };
    log = [];
    await writeJobState(state, stateFilePath);
    phase = 'running';
    const persist = async ({ records: current, state: currentState, catalogueTotal: total }) => {
      await writeLearningContent(current, CONTENT_FILE);
      await writeCrawlManifest(current, total, MANIFEST_FILE);
      counters = { ...currentState.counters };
      log = currentState.log;
      await writeJobState(currentState, stateFilePath);
    };
    jobAbort = new AbortController();
    jobPromise = (async () => {
      try {
        const finalState = await (runner ?? defaultRunner)({
          action: 'start', queue, records, options, state, signal: jobAbort.signal, persist, catalogueTotal,
        });
        // Fakes in unit tests may resolve without a state object; only adopt a
        // real terminal phase (runCrawlJob returns { phase: 'finished'|'idle'|… }).
        if (finalState && typeof finalState.phase === 'string') phase = finalState.phase;
      } catch (error) {
        phase = 'idle';
        if (state) { state.phase = 'idle'; state.finishedAt = new Date().toISOString(); await writeJobState(state, stateFilePath).catch(() => undefined); }
        log = [...log, { lemma: '#job', cefr: '', ok: false, error: String(error).slice(0, 200) }].slice(-40);
      }
    })();
  };

  const defaultRunner = async ({ queue, records, options, state: initial, persist, catalogueTotal, signal }) => {
    const { runCrawlJob } = await import('./cambridge-crawl-job.mjs');
    return runCrawlJob({
      queue, records, fileUrl: CONTENT_FILE, stateFile: stateFilePath, catalogueTotal,
      concurrency: options.concurrency, delayMs: options.delayMs, persist, signal,
    });
  };

  return {
    name: 'cambridge-crawl',
    configureServer(server) {
      server.middlewares.use('/api/cambridge-crawl', async (request, response) => {
        const url = new URL(request.url ?? '', 'http://localhost');
        // Connect strips the mount prefix in production (/status); unit tests call
        // the handler directly with the full path (/api/cambridge-crawl/status).
        const route = url.pathname.replace(/^\/api\/cambridge-crawl/, '') || '/';
        const method = request.method ?? 'GET';
        if (route === '/status' && method === 'GET') {
          let payload;
          if (phase === 'idle' || phase === 'finished') {
            const { catalogue, records, catalogueTotal: total } = await (loader ?? defaultLoader)();
            const freshQueue = buildCrawlQueue({ catalogue, records });
            const freshByLevel = { B2: 0, B1: 0, A2: 0, A1: 0 };
            freshQueue.forEach((item) => { if (item.cefr in freshByLevel) freshByLevel[item.cefr] += 1; });
            payload = { phase, options: state?.options ?? {}, counters, log, queue: freshQueue.length, catalogueTotal: total, pendingByLevel: freshByLevel };
          } else {
            payload = buildStatusPayload();
          }
          sendJson(response, 200, payload);
          return;
        }
        if (route === '/start' && method === 'POST') {
          if (phase === 'running' || phase === 'paused') { sendJson(response, 409, { error: 'Đang có job chạy.' }); return; }
          let options;
          try { options = validateStartOptions(await readJson(request)); } catch { sendJson(response, 400, { error: 'tùy chọn không hợp lệ' }); return; }
          try { await spawn(options); sendJson(response, 200, buildStatusPayload()); } catch (error) { sendJson(response, 500, { error: String(error).slice(0, 200) }); }
          return;
        }
        if (route === '/pause' && method === 'POST') {
          if (phase !== 'running') { sendJson(response, 409, { error: 'Không có job đang chạy.' }); return; }
          if (state) { state.phase = 'paused'; await writeJobState(state, stateFilePath); }
          phase = 'paused';
          sendJson(response, 200, buildStatusPayload());
          return;
        }
        if (route === '/stop' && method === 'POST') {
          if (phase !== 'running' && phase !== 'paused') { sendJson(response, 409, { error: 'Không có job hoạt động.' }); return; }
          if (state) { state.phase = 'stopping'; await writeJobState(state, stateFilePath); }
          phase = 'stopping';
          // Hủy batch đang chạy để job trả về idle ngay, không chờ crawl xong.
          jobAbort?.abort();
          sendJson(response, 200, buildStatusPayload());
          return;
        }
        if (route === '/resume' && method === 'POST') {
          if (phase === 'running') { sendJson(response, 409, { error: 'Job đang chạy.' }); return; }
          if (phase === 'stopping' && jobPromise) { sendJson(response, 409, { error: 'Job đang dừng hẳn, đợi vài giây.' }); return; }
          if (phase === 'paused' && jobPromise) {
            // Job nền còn sống: chỉ bật lại phase, loop tự tiếp tục.
            if (state) { state.phase = 'running'; await writeJobState(state, stateFilePath); }
            phase = 'running';
            sendJson(response, 200, buildStatusPayload());
            return;
          }
          // Restart dev-server giữa chừng: không có job nền → spawn mới với options đã lưu.
          try {
            const last = await readJobState(stateFilePath);
            const options = validateStartOptions({ ...last.options, limit: last.options.limit });
            await spawn(options);
            sendJson(response, 200, buildStatusPayload());
          } catch (error) { sendJson(response, 500, { error: String(error).slice(0, 200) }); }
          return;
        }
        if (route === '/prompt' && method === 'GET') {
          const minLevel = url.searchParams.get('minLevel');
          const { records } = await (loader ?? defaultLoader)();
          const prompt = await (promptBuilder ?? buildGd2Prompt)([...records.values()], { minLevel: minLevel && LEVELS.has(minLevel) ? minLevel : null });
          sendJson(response, 200, { prompt });
          return;
        }
        sendJson(response, 405, { error: 'METHOD_NOT_ALLOWED' });
      });
    },
  };
}