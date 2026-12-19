# Cambridge Crawl Job Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho phép chạy crawl Cambridge (GD1) từ UI khi `npm run dev`, với rate limit, theo dõi tiến trình, pause/resume/stop, checkpoint an toàn; và sinh prompt dịch GD2 theo thứ tự level cao→thấp.

**Architecture:** Vite dev-server plugin (`/api/cambridge-crawl/*`) quản lý một job nền chạy Crawlee + Playwright + Camoufox trên máy local. Checkpoint = chính dữ liệu `public/data/learning-content.json` (chỉ crawl từ chưa có `cambridge` field), cộng thêm file trạng thái `.cambridge-crawl/job-state.json` (options + log + phase) để resume sau restart dev-server. Rate limit qua `concurrency` (1–3) + `delayMs` giữa các batch. GD2 là prompt dịch thuần sắp theo B2→B1→A2→A1.

**Tech Stack:** Crawlee `PlaywrightCrawler`, `camoufox-js`, Playwright Firefox, Vite `configureServer` middleware, Vitest (jsdom + node), React.

**Spec:** `docs/superpowers/specs/2026-09-19-cambridge-crawl-job-design.md`

## Global Constraints

- Crawl chạy **local-only** (chỉ khi `npm run dev`); bản build static hiển thị thông báo "chỉ chạy khi mở bằng npm run dev".
- GD1 tự động vào `learning-content.json`; **GD2 thủ công ngoài** (copy prompt → LLM → dán về import qua panel cũ).
- Thứ tự crawl **cao→thấp**: `B2 → B1 → A2 → A1` (Oxford 3000 không có C-level), nhánh đều theo `lemma` a-z.
- Chỉ crawl từ chưa có `cambridge` field; KHÔNG đụng `aiLearning`/`definition`/`glossVi` đã có.
- Cấu hình Camoufox đã chứng minh (spike): `retryOnBlocked:false`, `sessionPoolOptions:{blockedStatusCodes:[]}`, `browserPoolOptions:{useFingerprints:false}`, `handleCloudflareChallenge()`, poll `.entry-body` ≤12×2500ms.
- `cambridge` record giữ schema cũ (`url`, `ipa:{uk,us}`, `examples`, `fetchedAt`) và thêm `entries` — không phá consumer cũ.
- Dữ liệu mới: `crawlee` + `camoufox-js` vào `devDependencies` (không `--no-save`); browser Camoufox qua `npx camoufox-js fetch`.
- Không test crawler trong CI (Camoufox/Cloudflare không ổn định); orchestration test bằng fetchWord/crawlBatch giả lập.
- Giữ nguyên `scripts/firecrawl-cambridge.mjs` + `crawl-cambridge-batch.mjs` (CLI dự phòng).

---
### Task 1: Crawl queue builder

**Files:**
- Create: `scripts/cambridge-crawl-queue.mjs`
- Test: `tests/unit/cambridgeCrawlQueue.test.ts`

**Interfaces:**
- Produces: `export const LEVELS = ['B2','B1','A2','A1']`; `export function buildCrawlQueue({ catalogue, records, minLevel = null, limit })` → `Array<{ id: string, lemma: string, cefr: string }>`.
  - `catalogue`: array items `{ id, lemma, cefr }` (từ `public/data/oxford-3000.json`).
  - `records`: `Map<string, { cambridge?, ... }>` (từ `learning-content.json`).
  - `minLevel`: level thấp nhất muốn gồm (cao→thấp); `null` = tất cả.
  - `limit`: số từ tối đa; không có/`>0` mới áp dụng.
  - Trả về danh sách loại từ đã có `cambridge`, sắp rank level (B2=0,B1=1,A2=2,A1=3) rồi `lemma` a-z.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest';
import { buildCrawlQueue, LEVELS } from '../../scripts/cambridge-crawl-queue.mjs';

const catalogue = [
  { id: 'ox-a1', lemma: 'apple', cefr: 'A1' },
  { id: 'ox-b1', lemma: 'ability', cefr: 'B1' },
  { id: 'ox-b2', lemma: 'abandon', cefr: 'B2' },
  { id: 'ox-a2', lemma: 'airport', cefr: 'A2' },
  { id: 'ox-b2-done', lemma: 'accept', cefr: 'B2' },
];

describe('buildCrawlQueue', () => {
  it('exposes levels high-to-low', () => {
    expect(LEVELS).toEqual(['B2', 'B1', 'A2', 'A1']);
  });

  it('sorts pending words high-to-low then by lemma, skipping those with cambridge', () => {
    const records = new Map([['ox-b2-done', { id: 'ox-b2-done', cambridge: { url: 'x' } }]]);
    const queue = buildCrawlQueue({ catalogue, records });
    expect(queue.map((item) => item.id)).toEqual(['ox-b2', 'ox-b1', 'ox-a2', 'ox-a1']);
  });

  it('respects minLevel (includes that level and everything above)', () => {
    const queue = buildCrawlQueue({ catalogue, records: new Map(), minLevel: 'B1' });
    expect(queue.map((item) => item.cefr)).toEqual(['B2', 'B1']);
  });

  it('applies a positive limit after sorting', () => {
    const queue = buildCrawlQueue({ catalogue, records: new Map(), limit: 2 });
    expect(queue.map((item) => item.id)).toEqual(['ox-b2', 'ox-b1']);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/cambridgeCrawlQueue.test.ts`
Expected: FAIL — module/function not found.

- [ ] **Step 3: Write minimal implementation**

```js
export const LEVELS = ['B2', 'B1', 'A2', 'A1'];

const RANK = { B2: 0, B1: 1, A2: 2, A1: 3 };

export function buildCrawlQueue({ catalogue, records, minLevel = null, limit }) {
  const minRank = minLevel ? RANK[minLevel] : Infinity;
  const pending = catalogue
    .filter((item) => !records.get(item.id)?.cambridge)
    .filter((item) => item.cefr === undefined || RANK[item.cefr] <= minRank)
    .sort((a, b) => RANK[a.cefr] - RANK[b.cefr] || a.lemma.localeCompare(b.lemma));
  const sliced = Number.isFinite(Number(limit)) && Number(limit) > 0 ? pending.slice(0, Number(limit)) : pending;
  return sliced.map((item) => ({ id: item.id, lemma: item.lemma, cefr: item.cefr }));
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/cambridgeCrawlQueue.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add scripts/cambridge-crawl-queue.mjs tests/unit/cambridgeCrawlQueue.test.ts
git commit -m "feat(crawl): build ordered crawl queue high-to-low by CEFR level"
```

---
### Task 2: Job-state module

**Files:**
- Create: `scripts/cambridge-crawl-state.mjs`
- Test: `tests/unit/cambridgeCrawlState.test.ts`

**Interfaces:**
- Produces:
  - `export const STATE_FILE` — `${cwd}/.cambridge-crawl/job-state.json`
  - `export function emptyState(options = {})` → `{ version:1, phase:'idle', options, startedAt:null, finishedAt:null, log:[], counters:{ done:0, failed:0 } }`
  - `export async function readJobState(fileUrl?)` → object (chuẩn hoá; file hỏng/mất → `emptyState({})`)
  - `export async function writeJobState(state, fileUrl?)` → ghi atomic (tmp + rename), tự tạo thư mục cha
  - `export function startOf(state)` → copy state với `phase:'running'`, `startedAt` giữ giá trị cũ nếu có
  - `export function pushLog(state, entry)` → giữ tối đa 40 entry `{ lemma, cefr, ok, error? }`

- [ ] **Step 1: Write the failing test**

```ts
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  emptyState, readJobState, writeJobState, startOf, pushLog,
} from '../../scripts/cambridge-crawl-state.mjs';

describe('cambridge crawl job state', () => {
  it('returns an idle empty state when no file exists', async () => {
    const state = await readJobState('/tmp/does-not-exist-state.json');
    expect(state.phase).toBe('idle');
    expect(state.counters).toEqual({ done: 0, failed: 0 });
    expect(Array.isArray(state.log)).toBe(true);
  });

  it('writes and reads back atomically through a temp dir', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'crawl-state-'));
    const file = path.join(dir, 'job-state.json');
    const state = emptyState({ concurrency: 2, delayMs: 800 });
    await writeJobState(state, file);
    const readBack = await readJobState(file);
    expect(readBack.options).toEqual({ concurrency: 2, delayMs: 800 });
  });

  it('keeps startedAt across startOf calls and sets phase to running', () => {
    const state = startOf(emptyState({}));
    const again = startOf(state);
    expect(again.phase).toBe('running');
    expect(again.startedAt).toBe(state.startedAt);
  });

  it('keeps at most 40 log entries', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'crawl-state-log-'));
    const file = path.join(dir, 'job-state.json');
    let state = startOf(emptyState({}));
    for (let i = 0; i < 50; i += 1) pushLog(state, { lemma: `w${i}`, cefr: 'B2', ok: true });
    await writeJobState(state, file);
    const readBack = await readJobState(file);
    expect(readBack.log).toHaveLength(40);
    expect(readBack.log[0].lemma).toBe('w10');
  });

  it('recovers from a corrupted file', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'crawl-state-bad-'));
    const file = path.join(dir, 'job-state.json');
    await writeJobState({ not: 'the shape' }, file).catch(() => undefined);
    await (await import('node:fs/promises')).writeFile(file, '{broken json');
    const state = await readJobState(file);
    expect(state.phase).toBe('idle');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/unit/cambridgeCrawlState.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Write minimal implementation**

```js
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const STATE_FILE = path.join(process.cwd(), '.cambridge-crawl', 'job-state.json');
const MAX_LOG = 40;

export function emptyState(options = {}) {
  return { version: 1, phase: 'idle', options, startedAt: null, finishedAt: null, log: [], counters: { done: 0, failed: 0 } };
}

function normalize(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    version: 1,
    phase: ['idle', 'running', 'paused', 'stopping', 'finished'].includes(raw.phase) ? raw.phase : base.phase,
    options: raw.options && typeof raw.options === 'object' ? raw.options : base.options,
    startedAt: raw.startedAt ?? base.startedAt,
    finishedAt: raw.finishedAt ?? base.finishedAt,
    log: Array.isArray(raw.log) ? raw.log.slice(-MAX_LOG) : base.log,
    counters: {
      done: Number.isFinite(raw.counters?.done) ? raw.counters.done : 0,
      failed: Number.isFinite(raw.counters?.failed) ? raw.counters.failed : 0,
    },
  };
}

export async function readJobState(fileUrl = STATE_FILE) {
  try {
    return normalize(JSON.parse(await readFile(fileUrl, 'utf8')));
  } catch {
    return emptyState({});
  }
}

export async function writeJobState(state, fileUrl = STATE_FILE) {
  const parsed = typeof fileUrl === 'string' ? fileUrl : new URL(fileUrl).pathname;
  await mkdir(path.dirname(parsed), { recursive: true });
  const tmp = `${parsed}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(normalize(state), null, 2));
  await rename(tmp, parsed);
}

export function startOf(state) {
  return { ...normalize(state), phase: 'running', startedAt: state.startedAt ?? new Date().toISOString() };
}

export function pushLog(state, entry) {
  state.log = [...state.log, entry].slice(-MAX_LOG);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/unit/cambridgeCrawlState.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Add gitignore entries and commit**

- [ ] **Step 5a:** Modify `.gitignore` — thêm:

```
.cambridge-crawl/
/storage/
```

- [ ] **Step 5b: Commit**

```bash
git add scripts/cambridge-crawl-state.mjs tests/unit/cambridgeCrawlState.test.ts .gitignore
git commit -m "feat(crawl): durable job state with atomic writes and resume-safe normalize"
```

---
### Task 3: Crawler job (GD1) — orchestration + GD1 shaping

**Files:**
- Modify: `package.json` (devDependencies `crawlee`, `camoufox-js`)
- Create: `scripts/cambridge-crawl-job.mjs`
- Test: `tests/unit/cambridgeCrawlJob.test.ts`
- Doc note: ràng buộc `npx camoufox-js fetch` (browser cache). Ghi trong mục Commit step of install.

**Interfaces:**
- Produces:
  - `export function shapeGd1(item, extracted)` → `{ url, ipa:{uk,us}|null, entries:[{id,pos,def,cefr,examples[]}], examples[], fetchedAt }` (schema cũ + `entries`)
  - `export async function runCrawlJob({ queue, records, fileUrl, stateFile, catalogueTotal, concurrency = 2, delayMs = 800, crawlBatch = defaultCrawlBatch, persist })` → `{ phase, done, failed }`
    - `crawlBatch(items, concurrency)` → `Array<{ item, ok, extracted?, error? }>` (mắc ngoặc để test; default là Camoufox thật)
    - `persist({ records, state, catalogueTotal, startedAt })` → ghi `learning-content.json` + manifest + job-state (mặc định ghi thẳng vào `public/data`)
    - Lặp theo batch cỡ `concurrency`; giữa batch: nếu `phase==='paused'` chờ 300ms; nếu `phase==='stopping'` dừng; `delayMs` chờ giữa các batch.
  - `export const PAGE_EXTRACTOR` — chuỗi JS chạy trong `page.evaluate` (không cần retain, nội bộ).

- [ ] **Step 1: Install dependencies and fetch browser**

```bash
npm install --save-dev crawlee camoufox-js
npx camoufox-js fetch
```

Expected: install ok; browser tải về cache (`~/.cache/camoufox`). Commit note: nếu máy khác clone repo, phải chạy `npx camoufox-js fetch` trước khi dùng crawl.

- [ ] **Step 2: Write the failing shaping test**

```ts
import { describe, expect, it } from 'vitest';
import { shapeGd1 } from '../../scripts/cambridge-crawl-job.mjs';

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
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/unit/cambridgeCrawlJob.test.ts`
Expected: FAIL — `shapeGd1` not defined.

- [ ] **Step 4: Write the shaping + orchestration implementation**

```js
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
  const entry = document.querySelector('.entry-body');
  if (!entry) return null;
  const LEVEL = /^(A1|A2|B1|B2|C1|C2)$/;
  const senses = [...entry.querySelectorAll('.ddef_block')].map((block) => ({
    def: block.querySelector('.def')?.innerText?.trim() ?? '',
    cefr: [...block.querySelectorAll('.ddef-info, .epp-xref')].map((el) => el.innerText.trim()).find((text) => LEVEL.test(text)) ?? null,
    examples: [...block.querySelectorAll('.examp')].slice(0, 3).map((el) => el.innerText.replace(/\\s+/g, ' ').trim()),
  })).filter((sense) => sense.def);
  return {
    headword: entry.querySelector('.headword')?.innerText?.trim() ?? '',
    pos: entry.querySelector('.pos')?.innerText?.trim() ?? '',
    ipa: [...entry.querySelectorAll('.pron .ipa')].slice(0, 2).map((el) => el.innerText.trim()),
    senses,
  };
}`;

export function shapeGd1(item, extracted) {
  const senses = Array.isArray(extracted?.senses) ? extracted.senses : [];
  const entries = senses.map((sense, index) => ({
    id: index + 1,
    pos: extracted.pos ?? '',
    def: sense.def,
    cefr: sense.cefr ?? null,
    examples: sense.examples ?? [],
  }));
  const examples = senses.flatMap((sense) => sense.examples ?? []).slice(0, 5);
  return {
    url: item.url,
    ipa: extracted?.ipa?.length >= 2 ? { uk: normIpa(extracted.ipa[0]), us: normIpa(extracted.ipa[1]) } : null,
    entries,
    examples,
    fetchedAt: new Date().toISOString(),
  };
}

async function defaultCrawlBatch(items, concurrency) {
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
  await crawler.run(items.map((item) => ({ url: item.url, label: item.lemma }))).catch(() => undefined);
  return [...results.values()];
}

export async function runCrawlJob({
  queue, records, fileUrl, stateFile, catalogueTotal,
  concurrency = 2, delayMs = 800,
  crawlBatch = defaultCrawlBatch, persist,
}) {
  let state = startOf(await readJobState(stateFile));
  const counters = { done: 0, failed: 0 };
  await writeJobState(state, stateFile);

  for (let index = 0; index < queue.length; index += concurrency) {
    state = await readJobState(stateFile);
    while (state.phase === 'paused') {
      await sleep(300);
      state = await readJobState(stateFile);
    }
    if (state.phase === 'stopping') break;
    const batch = queue.slice(index, index + concurrency);
    const results = await crawlBatch(batch, concurrency);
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

  state.phase = state.phase === 'stopping' ? 'idle' : state.phase === 'paused' ? 'paused' : 'finished';
  state.finishedAt = new Date().toISOString();
  await writeJobState(state, stateFile);
  return state;
}
```

Notes:
- **`PAGE_EXTRACTOR` bắt buộc đã là STRING** (template literal). `ctx.page.evaluate(string)` của Playwright đánh giá biểu thức string; một anonymous function expression `() => {...}` trả về object hàm → không serializable → `undefined` (mọi từ lỗi `empty entry`). Do đó phải gọi như IIFE: `` ctx.page.evaluate(`(${PAGE_EXTRACTOR})()`) ``. Không đổi `PAGE_EXTRACTOR` thành function thật vì unit test cần handle cụ thể.
- `runCrawlJob` đọc phase từ file **đầu mỗi vòng lặp batch** (và trong khi chờ pause) — plugin cùng tiến trình ghi file để pause/stop (đơn giản, restart-safe, không đánh nhau in-memory). Bắt đầu/tiếp nối chú ý: **không gọi `runCrawlJob` lần 2 khi job nền còn sống** (see Task 4 resume).
- Trước mỗi lần persist/ghi state cuối batch, loop nối phase external từ file (`paused`/`stopping`) — plugin `/pause`, `/stop` ghi file bất cứ lúc nào; nếu không nối, `writeJobState(state)` cuối batch sẽ ghi đè yêu cầu pause/stop vừa đặt (thời gian thực: stop giữa `delayMs` bị mất).
- Hàng đợi không cần đánh dấu per-word trong state — data là checkpoint (từ thành công vào `learning-content.json`).

- [ ] **Step 4b:** Create `scripts/learning-content-writer.mjs`

```js
import { readFile, writeFile } from 'node:fs/promises';

export async function writeLearningContent(records, fileUrl) {
  await writeFile(fileUrl, JSON.stringify([...records.values()], null, 2));
}

export async function writeCrawlManifest(records, catalogueTotal, manifestUrl) {
  await writeFile(manifestUrl, JSON.stringify({
    schemaVersion: 2,
    total: catalogueTotal,
    cambridgeReady: [...records.values()].filter((record) => record.status === 'cambridge-ready').length,
    generatedAt: new Date().toISOString(),
  }, null, 2));
}

export async function loadContentFiles({ contentUrl, manifestUrl }) {
  let existing = [];
  try { existing = JSON.parse(await readFile(contentUrl, 'utf8')); } catch { /* first run */ }
  const records = new Map(existing.map((record) => [record.id, record]));
  return { records };
}
```

- [ ] **Step 5: Write the orchestration test (injected crawlBatch/persist)**

```ts
import { describe, expect, it } from 'vitest';
import { runCrawlJob } from '../../scripts/cambridge-crawl-job.mjs';
import { readJobState, writeJobState } from '../../scripts/cambridge-crawl-state.mjs';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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
});
```

Note: test "stop break loop" seed trạng thái `stopping` vào file state (viết bằng chính `writeJobState`) ngay trong `crawlBatch` — xác minh loop đọc lại file giữa batch và break. Test pause seed `paused` rồi tự unpause sau 450 ms, đồng thời assert thời gian chạy ≥ 400 ms để bắt lỗi ghi đè phase external.

- [ ] **Step 6: Run tests**

Run: `npx vitest run tests/unit/cambridgeCrawlJob.test.ts`
Expected: PASS (7 tests: 3 shape + 4 orchestration). Với test 2 chờ điều kiện: dùng `queue.find` cho `result.item` — đảm bảo `result.item.lemma` khớp.

- [ ] **Step 7: Build/test whole suite for regressions**

```bash
npm test
npm run build
```

Expected: PASS, không vỡ gì (module mới không được import bởi app/scripts cũ).

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json scripts/cambridge-crawl-job.mjs scripts/learning-content-writer.mjs tests/unit/cambridgeCrawlJob.test.ts
git commit -m "feat(crawl): Camoufox crawl job with GD1 shaping and checkpoint writes"
```

---
### Task 4: Vite plugin endpoints + GD2 prompt

**Files:**
- Create: `scripts/cambridge-gd2-prompt.mjs`
- Create: `scripts/cambridge-crawl-vite-plugin.mjs`
- Modify: `vite.config.ts`
- Test: `tests/unit/cambridgeCrawlVitePlugin.test.ts`, `tests/unit/cambridgeGd2Prompt.test.ts`

**Interfaces:**
- Produces:
  - `cambridge-gd2-prompt.mjs`:
    - `export function sortByLevelThenLemma(records)` → sắp cao→thấp, giữ nguyên không mutate
    - `export function buildGd2Prompt(records, { minLevel = null })` → string prompt (dịch thuần; đầu ra import được qua `parseCambridgeImport`)
  - `cambridge-crawl-vite-plugin.mjs`:
    - `export function cambridgeCrawlPlugin({ loader, runner, promptBuilder, stateFilePath = STATE_FILE } = {})` → đối tượng vite plugin, middleware `/api/cambridge-crawl/*`: `stateFilePath` cho phép test dùng file state tạm (không đụng `.cambridge-crawl/job-state.json` thật):
      - `GET /api/cambridge-crawl/status` → `{ phase, options, counters, log, queue, catalogueTotal, pendingByLevel }`
      - `POST /api/cambridge-crawl/start` body `{ minLevel?, limit?, concurrency?, delayMs? }` → `{ phase:'running' }`; `409` nếu phase đang `running|paused`
      - `POST /api/cambridge-crawl/pause` → `{ phase:'paused' }`; `409` nếu không `running`
      - `POST /api/cambridge-crawl/resume` → bắt đầu lại từ dữ liệu hiện có (công việc khởi động chạy với mình); `{ phase:'running' }`; `409` nếu đang chạy
      - `POST /api/cambridge-crawl/stop` → `{ phase:'idle' }`; `409` nếu không `running|paused`
      - `GET /api/cambridge-crawl/prompt?minLevel=A2` → `{ prompt }` plain text
    - Valid hóa `concurrency` int 1–3, `delayMs` int 250–3000, `limit` int dương, `minLevel ∈ {A1,A2,B1,B2} ∪ null`; sai → `400`.
  - Default `loader()`: đọc `public/data/oxford-3000.json` + `learning-content.json` (+ manifest) trả `{ catalogue, records, catalogueTotal }`.

- [ ] **Step 1: Write the failing GD2 prompt test**

```ts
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
```

- [ ] **Step 2: Run the GD2 test to see it fail**

Run: `npx vitest run tests/unit/cambridgeGd2Prompt.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the GD2 prompt module**

```js
const LEVEL_RANK = { B2: 0, B1: 1, A2: 2, A1: 3 };

export function sortByLevelThenLemma(records) {
  return records
    .filter((record) => record.cambridge && typeof record.lemma === 'string')
    .sort((a, b) => (LEVEL_RANK[a.cefr] ?? 4) - (LEVEL_RANK[b.cefr] ?? 4) || a.lemma.localeCompare(b.lemma));
}

export function buildGd2Prompt(records, { minLevel = null } = {}) {
  const minRank = minLevel ? LEVEL_RANK[minLevel] : Infinity;
  const wordList = sortByLevelThenLemma(records)
    .filter((record) => LEVEL_RANK[record.cefr] <= minRank)
    .map(({ id, lemma, cefr, pos, cambridge }) => ({
      id, lemma, cefr, pos,
      entries: (cambridge.entries ?? []).map((sense) => ({
        id: sense.id, cefr: sense.cefr ?? cefr, senseEn: sense.def, examples: sense.examples ?? [],
      })),
    }));
  return [
    'Bạn là biên tập viên dịch từ điển Anh–Việt. Dịch các nghĩa và ví dụ đã crawl từ Cambridge sang tiếng Việt tự nhiên.',
    'Luật:',
    '1. Với MỖI từ trong danh sách, giữ nguyên id/lemma. Với MỖI sense giữ nguyên id, cefr, senseEn (tiếng Anh đã có, không sửa), chỉ điền vi (bản dịch tự nhiên).',
    '2. Với MỖI example giữ nguyên en (đã có), điền vi. Nếu examples rỗng thì để mảng rỗng.',
    '3. Không bịa nghĩa; dịch sát nghĩa senseEn. Không thêm/sót từ.',
    '4. Chỉ trả về DUY NHẤT JSON array hợp lệ (không code block, không prose, không markdown).',
    '5. Escape chuỗi có dấu ngoặc kép trong nội dung câu ví dụ/vi (dùng \\"). Giữa các phần tử có đủ dấu phẩy; không dấu phẩy thừa trước } hoção ].',
    '',
    'Danh sách từ (đã sắp theo level cao→thấp):',
    '```json',
    JSON.stringify(wordList, null, 2),
    '```',
    '',
    'Output JSON: [ { "id": "...", "lemma": "...", "senses": [ { "id": 1, "cefr": "B2", "senseEn": "...", "vi": "...", "examples": [ { "en": "...", "vi": "..." } ] } ] } ]',
  ].join('\n');
}
```

- [ ] **Step 4: Run GD2 test to pass**

Run: `npx vitest run tests/unit/cambridgeGd2Prompt.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Write the failing plugin test**

```ts
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { cambridgeCrawlPlugin } from '../../scripts/cambridge-crawl-vite-plugin.mjs';

type Middleware = (request: Readable & { method?: string; url?: string }, response: FakeResponse) => Promise<void>;

class FakeResponse {
  statusCode = 200;
  headers = new Map<string, string>();
  body = '';
  setHeader(name: string, value: string) { this.headers.set(name.toLowerCase(), value); }
  end(body = '') { this.body = body; }
}

function createHandler(overrides: Record<string, unknown> = {}) {
  let registeredPath = '';
  let handler: Middleware | undefined;
  const runner = overrides.runner ?? (async () => undefined);
  const loader = overrides.loader ?? (async () => ({ catalogue: [], records: new Map(), catalogueTotal: 0 }));
  const promptBuilder = overrides.promptBuilder ?? (() => 'PROMPT');
  const plugin = cambridgeCrawlPlugin({
    loader,
    runner: async (args: { action: string; state: unknown }) => { await runner(args); },
    promptBuilder: async (records: unknown, opts: unknown) => promptBuilder(records, opts),
    // File state tạm: test không được đụng .cambridge-crawl/job-state.json thật.
    stateFilePath: `/tmp/crawl-vite-test-${Date.now()}-${Math.random().toString(36).slice(2)}.json`,
  });
  plugin.configureServer({ middlewares: { use: (p: string, middleware: Middleware) => { registeredPath = p; handler = middleware; } } });
  expect(registeredPath).toMatch(/^\/api\/cambridge-crawl/);
  if (!handler) throw new Error('expected middleware');
  return handler;
}

async function invoke(handler: Middleware, { method = 'GET', url = '/api/cambridge-crawl/status', body = '' }: { method?: string; url?: string; body?: string } = {}) {
  const response = new FakeResponse();
  await handler(Object.assign(Readable.from(body), { method, url }), response);
  return { status: response.statusCode, body: response.body ? JSON.parse(response.body) : undefined };
}

describe('Cambridge crawl Vite plugin', () => {
  it('returns status with queue stats', async () => {
    const handler = createHandler({ loader: async () => ({ catalogue: [{ id: 'a', lemma: 'abandon', cefr: 'B2' }], records: new Map(), catalogueTotal: 1 }) });
    const result = await invoke(handler);
    expect(result.status).toBe(200);
    expect(result.body.phase).toBe('idle');
    expect(result.body.pendingByLevel).toEqual({ B2: 1, B1: 0, A2: 0, A1: 0 });
  });

  it('starts a run and then refuses a second start while running', async () => {
    const handler = createHandler({ runner: async () => undefined });
    const first = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: JSON.stringify({ minLevel: 'B1', limit: 10, concurrency: 2, delayMs: 800 }) });
    expect(first.status).toBe(200);
    expect(first.body.phase).toBe('running');
    const second = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: '{}' });
    expect(second.status).toBe(409);
  });

  it('validates concurrency and delay ranges', async () => {
    const handler = createHandler();
    await expect(invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: JSON.stringify({ concurrency: 9 }) })).resolves.toMatchObject({ status: 400 });
    await expect(invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: JSON.stringify({ delayMs: 100 }) })).resolves.toMatchObject({ status: 400 });
  });

  it('pauses, stops, and resumes through phase transitions', async () => {
    const handler = createHandler({ runner: async () => undefined });
    await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: '{}' });
    const pause = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/pause' });
    expect(pause.body.phase).toBe('paused');
    const stop = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/stop' });
    expect(stop.body.phase).toBe('stopping');
  });

  it('serves the GD2 prompt with a minLevel filter', async () => {
    let seen: unknown = null;
    const handler = createHandler({ promptBuilder: (records: unknown, opts: unknown) => { seen = { records, opts }; return 'GD2'; } });
    const result = await invoke(handler, { method: 'GET', url: '/api/cambridge-crawl/prompt?minLevel=B1' });
    expect(result.status).toBe(200);
    expect(result.body.prompt).toBe('GD2');
    expect((seen as { opts: { minLevel: string } }).opts.minLevel).toBe('B1');
  });

  it('rejects methods other than GET for status', async () => {
    const handler = createHandler();
    await expect(invoke(handler, { method: 'PUT', url: '/api/cambridge-crawl/status' })).resolves.toMatchObject({ status: 405 });
  });

  it('serves the GD2 prompt without crashing on legacy cambridge records lacking lemma', async () => {
    const handler = createHandler({
      loader: async () => ({
        catalogue: [
          { id: 'a', lemma: 'abandon', cefr: 'B2' },
          { id: 'legacy', lemma: 'ability', cefr: 'B1' },
        ],
        records: new Map([
          ['a', { id: 'a', lemma: 'abandon', cefr: 'B2', cambridge: { url: 'u', ipa: null, entries: [{ id: 1, pos: 'verb', def: 'to leave', cefr: 'B2', examples: [] }] } }],
          ['legacy', { id: 'legacy', status: 'cambridge-ready', cambridge: { url: 'u', ipa: null } }],
        ]),
        catalogueTotal: 2,
      }),
    });
    const result = await invoke(handler, { method: 'GET', url: '/api/cambridge-crawl/prompt' });
    expect(result.status).toBe(200);
    expect(result.body.prompt).toContain('abandon');
  });

  it('refuses resume while the job is still stopping client-side', async () => {
    const handler = createHandler({ runner: () => new Promise(() => undefined) });
    await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: '{}' });
    const stop = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/stop' });
    expect(stop.body.phase).toBe('stopping');
    const resume = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/resume' });
    expect(resume.status).toBe(409);
  });
});
```

- [ ] **Step 6: Run the plugin test to see it fail**

Run: `npx vitest run tests/unit/cambridgeCrawlVitePlugin.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 7: Implement the plugin**

```js
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { buildCrawlQueue } from './cambridge-crawl-queue.mjs';
import { readJobState, writeJobState, startOf, pushLog } from './cambridge-crawl-state.mjs';
import { buildGd2Prompt } from './cambridge-gd2-prompt.mjs';
import { runCrawlJob } from './cambridge-crawl-job.mjs';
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
    jobPromise = (async () => {
      try {
        const finalState = await (runner ?? defaultRunner)({
          action: 'start', queue, records, options, state, persist, catalogueTotal,
        });
        phase = finalState.phase;
      } catch (error) {
        phase = 'idle';
        if (state) { state.phase = 'idle'; state.finishedAt = new Date().toISOString(); await writeJobState(state, stateFilePath).catch(() => undefined); }
        log = [...log, { lemma: '#job', cefr: '', ok: false, error: String(error).slice(0, 200) }].slice(-40);
      }
    })();
  };

  const defaultRunner = async ({ queue, records, options, state: initial, persist, catalogueTotal }) => {
    return runCrawlJob({
      queue, records, fileUrl: CONTENT_FILE, stateFile: stateFilePath, catalogueTotal,
      concurrency: options.concurrency, delayMs: options.delayMs, persist,
    });
  };

  return {
    name: 'cambridge-crawl',
    configureServer(server) {
      server.middlewares.use('/api/cambridge-crawl', async (request, response) => {
        const url = new URL(request.url ?? '', 'http://localhost');
        const route = url.pathname;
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
```

- [ ] **Step 8: Register the plugin in vite.config.ts**

Sửa dòng 4 và dòng 25 của `vite.config.ts`:

```ts
import { cambridgeCrawlPlugin } from './scripts/cambridge-crawl-vite-plugin.mjs';
```

```ts
plugins: [react(), imageSearchProxy, youtubeImportPlugin(), cambridgeCrawlPlugin(), VitePWA(...)]
```

- [ ] **Step 9: Run plugin tests**

Run: `npx vitest run tests/unit/cambridgeCrawlVitePlugin.test.ts tests/unit/cambridgeGd2Prompt.test.ts`
Expected: PASS — 11 tests (3 GD2 + 8 plugin: status/queue, double-start 409, validation 400, pause-stop-resume phases, GD2 prompt + minLevel, resume-during-stopping 409, prompt-with-legacy-record, 405). (Ghi chú: trong test runner thật, `startRun` gọi `runner` giả nên không bật browser.)

- [ ] **Step 10: Full regression + build**

```bash
npm test
npm run build
```

- [ ] **Step 11: Commit**

```bash
git add scripts/cambridge-gd2-prompt.mjs scripts/cambridge-crawl-vite-plugin.mjs vite.config.ts tests/unit/cambridgeCrawlVitePlugin.test.ts tests/unit/cambridgeGd2Prompt.test.ts
git commit -m "feat(crawl): vite plugin endpoints for start/pause/resume/stop/status/prompt"
```

---
### Task 5: UI client for the crawl API

**Files:**
- Create: `src/features/enrichments/cambridgeCrawlClient.ts`
- Test: `tests/unit/cambridgeCrawlClient.test.ts`

**Interfaces:**
- Produces:
  - `export class CrawlClientError extends Error` (`isSafeForUser = true`)
  - `export type CrawlPhase = 'idle'|'running'|'paused'|'stopping'|'finished'`
  - `export type CrawlStatus = { phase: CrawlPhase; options:{ minLevel?: string|null; limit?: number; concurrency?: number; delayMs?: number }; counters:{ done:number; failed:number }; log:Array<{ lemma:string; cefr:string; ok:boolean; error?:string }>; queue:number; catalogueTotal:number; pendingByLevel:Record<string, number> }`
  - `export type CrawlOptions = { minLevel?: string | null; limit?: number; concurrency?: number; delayMs?: number }`
  - `export type CrawlAction = 'start' | 'pause' | 'resume' | 'stop'`
  - `export type CrawlStartOptions = CrawlOptions`
  - `export function isCrawlStatus(body: unknown): body is CrawlStatus` — guard phase + counters số + log entries (lemma/cefr string, ok boolean, error string?), queue/catalogueTotal số, pendingByLevel object
  - `export async function fetchCrawlStatus(signal?)` → `CrawlStatus`
  - `export async function startCrawl(options: CrawlStartOptions, signal?)` → `CrawlStatus`
  - `export async function pauseCrawl(signal?)` → `CrawlStatus`
  - `export async function resumeCrawl(signal?)` → `CrawlStatus`
  - `export async function stopCrawl(signal?)` → `CrawlStatus`
  - `export async function fetchGd2Prompt(minLevel: string | null, signal?)` → `string`

- [ ] **Step 1: Write the failing client test**

```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CrawlClientError, startCrawl, fetchCrawlStatus, fetchGd2Prompt } from '../../src/features/enrichments/cambridgeCrawlClient';

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok, status,
    json: async () => body,
  } as unknown as Response;
}

describe('cambridgeCrawlClient', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('fetches and decodes crawl status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ phase: 'idle', options: {}, counters: { done: 0, failed: 0 }, log: [], queue: 5, catalogueTotal: 3002, pendingByLevel: { B2: 2, B1: 1, A2: 1, A1: 1 } })));
    const status = await fetchCrawlStatus();
    expect(status.phase).toBe('idle');
    expect(status.pendingByLevel.B2).toBe(2);
  });

  it('posts start options to the endpoint', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ phase: 'running' }));
    vi.stubGlobal('fetch', fetchMock);
    await startCrawl({ minLevel: 'B2', concurrency: 2, delayMs: 800 });
    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/cambridge-crawl/start');
    expect(JSON.parse(String(request.body))).toMatchObject({ minLevel: 'B2', concurrency: 2, delayMs: 800 });
  });

  it('surfaces safe error messages from the server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ error: 'Đang có job chạy.' }, false, 409)));
    await expect(startCrawl({})).rejects.toThrowError(CrawlClientError);
    await expect(startCrawl({})).rejects.toThrowError('Đang có job chạy.');
  });

  it('returns the GD2 prompt text', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ prompt: 'Dịch...' })));
    await expect(fetchGd2Prompt('B1')).resolves.toBe('Dịch...');
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run tests/unit/cambridgeCrawlClient.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the client**

```ts
const fallbackMessage = 'Không thể điều khiển crawl Cambridge lúc này.';

export class CrawlClientError extends Error {
  readonly isSafeForUser = true;
  constructor(message = fallbackMessage) {
    super(message);
    this.name = 'CrawlClientError';
  }
}

export type CrawlPhase = 'idle' | 'running' | 'paused' | 'stopping' | 'finished';

export type CrawlStatus = {
  phase: CrawlPhase;
  options: { minLevel?: string | null; limit?: number; concurrency?: number; delayMs?: number };
  counters: { done: number; failed: number };
  log: Array<{ lemma: string; cefr: string; ok: boolean; error?: string }>;
  queue: number;
  catalogueTotal: number;
  pendingByLevel: Record<string, number>;
};

export type CrawlOptions = {
  minLevel?: string | null;
  limit?: number;
  concurrency?: number;
  delayMs?: number;
};

export type CrawlAction = 'start' | 'pause' | 'resume' | 'stop';

export type CrawlStartOptions = CrawlOptions;

export function isCrawlStatus(body: unknown): body is CrawlStatus {
  if (!body || typeof body !== 'object') return false;
  const candidate = body as Partial<CrawlStatus>;
  const logOk = Array.isArray(candidate.log) && candidate.log.every(
    (entry): boolean => entry
      && typeof entry.lemma === 'string'
      && typeof entry.cefr === 'string'
      && typeof entry.ok === 'boolean'
      && (entry.error === undefined || typeof entry.error === 'string'),
  );
  return (['idle', 'running', 'paused', 'stopping', 'finished'] as CrawlPhase[]).includes(candidate.phase ?? '')
    && typeof candidate.counters?.done === 'number'
    && typeof candidate.counters?.failed === 'number'
    && logOk
    && typeof candidate.queue === 'number'
    && typeof candidate.catalogueTotal === 'number'
    && candidate.pendingByLevel !== undefined
    && typeof candidate.pendingByLevel === 'object';
}

async function request(path: string, init?: RequestInit): Promise<CrawlStatus> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new CrawlClientError();
  }
  const body: unknown = await response?.json?.().catch(() => undefined);
  const message = body && typeof body === 'object' && typeof (body as { error?: string }).error === 'string'
    ? (body as { error: string }).error
    : fallbackMessage;
  if (!response.ok) throw new CrawlClientError(message);
  if (!isCrawlStatus(body)) throw new CrawlClientError();
  return body;
}

const post = (path: string, body: CrawlStartOptions = {}, signal?: AbortSignal) =>
  request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });

export function fetchCrawlStatus(signal?: AbortSignal) {
  return request('/api/cambridge-crawl/status', { signal });
}
export function startCrawl(options: CrawlStartOptions, signal?: AbortSignal) {
  return post('/api/cambridge-crawl/start', options, signal);
}
export function pauseCrawl(signal?: AbortSignal) {
  return post('/api/cambridge-crawl/pause', {}, signal);
}
export function resumeCrawl(signal?: AbortSignal) {
  return post('/api/cambridge-crawl/resume', {}, signal);
}
export function stopCrawl(signal?: AbortSignal) {
  return post('/api/cambridge-crawl/stop', {}, signal);
}

export async function fetchGd2Prompt(minLevel: string | null, signal?: AbortSignal): Promise<string> {
  const query = minLevel ? `?minLevel=${minLevel}` : '';
  let response: Response;
  try {
    response = await fetch(`/api/cambridge-crawl/prompt${query}`, { signal });
  } catch {
    throw new CrawlClientError();
  }
  const body: unknown = await response?.json?.().catch(() => undefined);
  if (!response.ok) {
    const message = body && typeof body === 'object' && typeof (body as { error?: string }).error === 'string' ? (body as { error: string }).error : fallbackMessage;
    throw new CrawlClientError(message);
  }
  if (!body || typeof body !== 'object' || typeof (body as { prompt?: string }).prompt !== 'string') throw new CrawlClientError();
  return (body as { prompt: string }).prompt;
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npx vitest run tests/unit/cambridgeCrawlClient.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/features/enrichments/cambridgeCrawlClient.ts tests/unit/cambridgeCrawlClient.test.ts
git commit -m "feat(crawl): typed UI client for crawl job endpoints"
```

---
### Task 6: Crawl panel UI + mount

**Files:**
- Create: `src/features/enrichments/CambridgeCrawlPanel.tsx`
- Modify: `src/App.tsx` (mount), `tests/unit/App.test.tsx` (mock), `src/index.css` (nhỏ)
- Test: `tests/unit/cambridgeCrawlPanel.test.tsx`
- Reference: `src/features/enrichments/CambridgeEnrichmentPanel.tsx` (mẫu UI)

**Interfaces:**
- Consumes: `fetchCrawlStatus, startCrawl, pauseCrawl, resumeCrawl, stopCrawl, fetchGd2Prompt, CrawlClientError` (Task 5).
- Produces: component `CambridgeCrawlPanel` (không cần props; tự gọi client; nhận optional `onRefresh: () => Promise<void>`).

- [ ] **Step 1: Write the failing panel test**

```tsx
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CambridgeCrawlPanel } from '../../src/features/enrichments/CambridgeCrawlPanel';

const mocks = vi.hoisted(() => ({
  status: vi.fn(),
  start: vi.fn(),
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  prompt: vi.fn(),
}));

vi.mock('../../src/features/enrichments/cambridgeCrawlClient', async () => ({
  fetchCrawlStatus: mocks.status,
  startCrawl: mocks.start,
  pauseCrawl: mocks.pause,
  resumeCrawl: mocks.resume,
  stopCrawl: mocks.stop,
  fetchGd2Prompt: mocks.prompt,
  CrawlClientError: class CrawlClientError extends Error {},
}));

const idleStatus = { phase: 'idle', options: {}, counters: { done: 0, failed: 0 }, log: [], queue: 100, catalogueTotal: 3002, pendingByLevel: { B2: 40, B1: 30, A2: 20, A1: 10 } };

describe('CambridgeCrawlPanel', () => {
  afterEach(() => { cleanup(); vi.clearAllMocks(); });

  it('shows queue stats per level and a start button when idle', async () => {
    mocks.status.mockResolvedValue(idleStatus);
    render(<CambridgeCrawlPanel />);
    await waitFor(() => expect(screen.getByText(/40.*B2|B2.*40/)).toBeTruthy());
  });

  it('starts a crawl with the selected options', async () => {
    mocks.status.mockResolvedValue(idleStatus);
    mocks.start.mockResolvedValue({ ...idleStatus, phase: 'running' });
    render(<CambridgeCrawlPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Bắt đầu crawl/i }));
    expect(mocks.start).toHaveBeenCalled();
  });

  it('renders pause/resume/stop while running', async () => {
    mocks.status.mockResolvedValue({ ...idleStatus, phase: 'running' });
    render(<CambridgeCrawlPanel />);
    expect(await screen.findByRole('button', { name: /Tạm dừng/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Dừng hẳn/i })).toBeTruthy();
  });

  it('generates and shows the GD2 prompt', async () => {
    mocks.status.mockResolvedValue(idleStatus);
    mocks.prompt.mockResolvedValue('GD2 PROMPT TEXT');
    render(<CambridgeCrawlPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Tạo prompt dịch/i }));
    expect(await screen.findByText('GD2 PROMPT TEXT')).toBeTruthy();
  });
});
```

Xử lý text: test kiểm tra text `40` + `B2` xuất hiện cùng hàng — nếu khó, dùng `screen.getByText(/B2/)` thay vì regex phức tạp. Cập nhật step này khi viết.

- [ ] **Step 2: Run to see it fail**

Run: `npx vitest run tests/unit/cambridgeCrawlPanel.test.tsx`
Expected: FAIL — component not exported.

- [ ] **Step 3: Implement the panel**

```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  startCrawl, pauseCrawl, resumeCrawl, stopCrawl, fetchCrawlStatus, fetchGd2Prompt,
  type CrawlStatus, type CrawlStartOptions,
} from './cambridgeCrawlClient';

const POLL_MS = 1500;

type Props = { onRefresh?: () => Promise<void> };

export function CambridgeCrawlPanel({ onRefresh }: Props) {
  const [status, setStatus] = useState<CrawlStatus | null>(null);
  const [minLevel, setMinLevel] = useState('');
  const [limit, setLimit] = useState('');
  const [concurrency, setConcurrency] = useState('2');
  const [delayMs, setDelayMs] = useState('800');
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | null>(null);

  const running = status?.phase === 'running' || status?.phase === 'stopping';

  const refresh = useCallback(async () => {
    try {
      setStatus(await fetchCrawlStatus());
      setError('');
    } catch {
      setError('Không có dev-server crawl (chạy bằng npm run dev?); nút crawl chỉ dùng được ở chế độ dev.');
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [refresh]);

  useEffect(() => {
    if (!running) return;
    timer.current = window.setInterval(() => void refresh(), POLL_MS);
    return () => { if (timer.current) window.clearInterval(timer.current); };
  }, [running, refresh]);

  const run = async (action: () => Promise<CrawlStatus>) => {
    setBusy(true);
    setError('');
    try {
      setStatus(await action());
      if (typeof onRefresh === 'function') await onRefresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Có lỗi xảy ra.');
    } finally {
      setBusy(false);
    }
  };

  const handleStart = () => {
    const options: CrawlStartOptions = {};
    if (minLevel) options.minLevel = minLevel;
    const parsedLimit = Number(limit);
    if (limit && Number.isFinite(parsedLimit) && parsedLimit > 0) options.limit = parsedLimit;
    options.concurrency = Math.max(1, Math.min(3, Math.floor(Number(concurrency) || 2)));
    options.delayMs = Math.max(250, Math.min(3000, Math.floor(Number(delayMs) || 800)));
    void run(() => startCrawl(options));
  };

  const generatePrompt = async () => {
    setBusy(true);
    setError('');
    try {
      setPrompt(await fetchGd2Prompt(minLevel || null));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Có lỗi xảy ra.');
    } finally {
      setBusy(false);
    }
  };

  const pending = status?.pendingByLevel ?? {};
  const progressTotal = (status?.counters.done ?? 0) + (status?.counters.failed ?? 0);
  const progressPct = status?.queue ? Math.min(100, Math.round((progressTotal / (progressTotal + status.queue)) * 100)) : 0;

  return (
    <section className="enrichment-panel card">
      <header className="enrichment-head">
        <div>
          <span className="eyebrow">CRAWL CAMBRIDGE</span>
          <h2>Crawl nghĩa Cambridge tự động</h2>
        </div>
      </header>
      <p>
        Chạy <b>{status?.queue.toLocaleString('vi-VN') ?? '…'}</b> từ còn thiếu dữ liệu Cambridge
        (tổng <b>{status?.catalogueTotal.toLocaleString('vi-VN') ?? '…'}</b> từ), thứ tự level cao→thấp.
        Chỉ khả dụng khi mở bằng <code>npm run dev</code>.
      </p>
      <div className="level-filters">
        {(['B2', 'B1', 'A2', 'A1'] as const).map((level) => (
          <button className={minLevel === level ? 'active' : ''} disabled={running} key={level} onClick={() => setMinLevel(minLevel === level ? '' : level)}>
            {level}
            <span>{pending[level] ?? 0}</span>
          </button>
        ))}
      </div>
      <div className="enrichment-row">
        <label className="ai-field">
          <span>Giới hạn từ (trống = hết)</span>
          <input type="number" min={1} disabled={running} value={limit} onChange={(event) => setLimit(event.target.value)} />
        </label>
        <label className="ai-field">
          <span>Browser song song (1–3)</span>
          <input type="number" min={1} max={3} disabled={running} value={concurrency} onChange={(event) => setConcurrency(event.target.value)} />
        </label>
        <label className="ai-field">
          <span>Delay (ms)</span>
          <input type="number" min={250} max={3000} step={50} disabled={running} value={delayMs} onChange={(event) => setDelayMs(event.target.value)} />
        </label>
      </div>
      <div className="ai-actions">
        {(!status || status.phase === 'idle' || status.phase === 'finished') && (
          <button className="solid-button" onClick={handleStart} disabled={busy || running}>
            {busy ? 'Đang khởi động…' : 'Bắt đầu crawl'}
          </button>
        )}
        {status?.phase === 'running' && (
          <>
            <button className="outline-button" disabled={busy} onClick={() => void run(pauseCrawl)}>Tạm dừng</button>
            <button className="outline-button" disabled={busy} onClick={() => void run(stopCrawl)}>Dừng hẳn</button>
          </>
        )}
        {status?.phase === 'paused' && (
          <button className="solid-button" disabled={busy} onClick={() => void run(resumeCrawl)}>Chạy tiếp</button>
        )}
        {status?.phase === 'paused' && (
          <button className="outline-button" disabled={busy} onClick={() => void run(stopCrawl)}>Dừng hẳn</button>
        )}
        {status?.phase === 'running' && (
          <div className="crawl-progress" role="progressbar" aria-valuenow={progressPct}>
            <div className="crawl-progress-fill" style={{ width: `${progressPct}%` }} />
            <span>{progressTotal.toLocaleString('vi-VN')} từ đã xong · {progressPct}%</span>
          </div>
        )}
        {status && (status.phase !== 'idle') && (
          <p>
            Đã crawl <b>{status.counters.done}</b> · lỗi <b>{status.counters.failed}</b>
            {status.phase === 'paused' ? ' · đang tạm dừng' : ''}
            {status.phase === 'finished' ? ' · hoàn tất' : ''}
          </p>
        )}
      </div>
      {status && status.log.length > 0 && (
        <ul className="crawl-log">
          {status.log.slice(-8).reverse().map((entry, index) => (
            <li key={`${entry.lemma}-${index}`} className={entry.ok ? 'is-ok' : 'is-error'}>
              {entry.cefr} {entry.lemma} {entry.ok ? '✓' : `✗ ${entry.error ?? ''}`}
            </li>
          ))}
        </ul>
      )}
      <div className="enrichment-row">
        <div className="ai-actions">
          <button className="outline-button" disabled={busy} onClick={() => void generatePrompt()}>
            Tạo prompt dịch (theo level)
          </button>
        </div>
      </div>
      {prompt && (
        <label className="ai-field">
          <span>Prompt dịch (GD2) — thứ tự level cao→thấp</span>
          <textarea className="enrichment-textarea" aria-label="Prompt dịch" readOnly value={prompt} rows={12} spellCheck={false} />
        </label>
      )}
      {error && <div className="enrichment-report is-error"><p>{error}</p></div>}
    </section>
  );
}
```

- [ ] **Step 3b: Add minimal CSS** (`src/index.css` — cuối file):

```css
.crawl-progress { width: 100%; background: var(--muted, #e8e2d5); border-radius: 999px; overflow: hidden; position: relative; min-height: 1.4rem; }
.crawl-progress-fill { height: 100%; background: var(--accent, #d87b22); transition: width 0.4s ease; }
.crawl-progress span { position: absolute; inset: 0; text-align: center; line-height: 1.4rem; font-size: 0.8rem; }
.crawl-log { list-style: none; margin: 0.5rem 0 0; padding: 0; max-height: 220px; overflow-y: auto; display: grid; gap: 2px; }
.crawl-log li.is-ok { color: var(--ok, #1f7a3d); }
.crawl-log li.is-error { color: var(--danger, #c0392b); }
```

- [ ] **Step 4: Mount the panel in App.tsx**

Trong `src/App.tsx`, import + render ngay trước `<CambridgeEnrichmentPanel ... />` (dòng 815):

```tsx
import { CambridgeCrawlPanel } from './features/enrichments/CambridgeCrawlPanel';
```

```tsx
<CambridgeCrawlPanel onRefresh={onRefreshWords} />
<CambridgeEnrichmentPanel
  candidates={levelCandidates}
  allWords={words}
  onRefresh={onRefreshWords}
/>
```

- [ ] **Step 5: Mock the new panel in App.test.tsx**

Thêm cạnh các mock khác (dòng ~84):

```ts
vi.mock("../../src/features/enrichments/CambridgeCrawlPanel", () => ({
  CambridgeCrawlPanel: () => null,
}));
```

- [ ] **Step 6: Run the panel + app tests**

Run: `npx vitest run tests/unit/cambridgeCrawlPanel.test.tsx tests/unit/App.test.tsx`
Expected: PASS. (Nếu step "starts a crawl" gặp nhiều entry vì text trùng, dùng `fireEvent.click(screen.getByRole('button', { name: /Bắt đầu crawl/i }))`.)

- [ ] **Step 7: Full regression + build**

```bash
npm test
npm run build
```
Expected: toàn bộ test pass, build ok (tsc không lỗi kiểu).

- [ ] **Step 8: Manual smoke test**

```bash
npm run dev
```
Mở app → Settings/Catalogue → panel Crawl: bấm Start (minLevel B2, limit 3) → quan sát progress + log; Pause → Chạy tiếp; restart dev-server → Resume → tiếp tục đúng chỗ; bấm "Tạo prompt dịch" → copy prompt. Kiểm chứng:
```bash
curl -s http://localhost:5173/api/cambridge-crawl/status | head -c 600
cat public/data/learning-content.manifest.json
```

- [ ] **Step 9: Commit**

```bash
git add src/features/enrichments/CambridgeCrawlPanel.tsx src/App.tsx tests/unit/cambridgeCrawlPanel.test.tsx tests/unit/App.test.tsx src/index.css
git commit -m "feat(crawl): Cambridge crawl panel with progress, pause/resume, and GD2 prompt"
```

---
## Self-Review Check

**Spec coverage:**
- Queue/ordering B2→B1→A2→A1 + minLevel + limit → Task 1, Task 4.
- Rate limit (concurrency 1–3, delay 250–3000) → Task 3, Task 4 (validate), Task 6 (UI).
- Progress tracking/pause/resume/stop → Task 3 (loop phases), Task 4 (endpoints), Task 6 (UI + poll).
- Checkpoint resume sau restart dev-server → Task 2 (state file), Task 4 (`resume` rebuilds queue từ data hiện có).
- GD2 prompt theo thứ tự level → Task 4 (buildGd2Prompt), Task 6 (nút tạo prompt).
- Ghi `learning-content.json` + manifest sau mỗi batch → Task 3 (`persist`).
- Gitignore `.cambridge-crawl/` + `/storage/` → Task 2 Step 5a.
- devDependencies crawlee + camoufox-js → Task 3 Step 1.

**Placeholder scan:** không còn TBD/TODO; tất cả step có code cụ thể.

**Type consistency:** `buildCrawlQueue({catalogue, records, minLevel, limit})` khớp Task 1/4; `runCrawlJob({queue,records,fileUrl,stateFile,catalogueTotal,concurrency,delayMs,crawlBatch,persist})` khớp Task 3/4; `spawn` nền không-blocking + resume 2 nhánh (job sống / sau restart) khớp design; client functions khớp Task 5/6; `shapeGd1({lemma,url}, extracted)` schema `{url,ipa,entries,examples,fetchedAt}` nhất quán GD2 (Task 4 dùng `cambridge.entries[].def/senseEn`).

**Note về batch size:** `runCrawlJob` xử lý từng batch cỡ `concurrency`; pause chỉ ăn giữa các batch (≤ concurrency từ in-flight) — đã ghi trong design.