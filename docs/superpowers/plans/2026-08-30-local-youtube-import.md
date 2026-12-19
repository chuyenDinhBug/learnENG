# Local YouTube Link Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow a learner running the app locally to paste one YouTube URL, preview metadata plus generated timestamped dictation sentences, and save the lesson without manually pasting a transcript.

**Architecture:** A focused Vite middleware plugin exposes `POST /api/youtube-import`. A Node-only service invokes local `yt-dlp` through `execFile`, selects an English caption track, fetches only that WebVTT track, reuses the existing VTT segmenters, and returns a browser-safe preview. A React import panel confirms the preview before persisting the lesson to existing local storage; the current manual transcript flow remains available as fallback.

**Tech Stack:** React 19, TypeScript 6, Vite 8 middleware, Node `child_process`/`fs` APIs, local `yt-dlp`, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-08-30-local-youtube-import-design.md`

## Global Constraints

- Local Vite development only; no deployed backend in this phase.
- Never download video or audio.
- Accept only supported YouTube video URLs with an 11-character video ID.
- Prefer manual English captions, then English automatic captions.
- Practice chunks target 10 words, prefer 7–12 words, and never exceed 15 words; apply this to curated and imported lessons.
- Maximum video duration is 3,600 seconds; process timeout is 45 seconds; only one import may run at once.
- Never expose command output, environment values, cookies, or local paths to the browser.
- Keep manual SRT/WebVTT/timestamped transcript import available.
- Use fixed `execFile` arguments; never interpolate user input into a shell command.

---

## File structure

- Create `scripts/youtube-import-service.mjs`: URL validation, `yt-dlp` process runner, caption selection, WebVTT segmentation, preview mapping, stable service errors.
- Create `scripts/youtube-import-vite-plugin.mjs`: bounded JSON HTTP adapter and one-at-a-time request guard.
- Modify `vite.config.ts`: register the local import plugin next to the existing image-search plugin.
- Create `src/features/dictation/youtubeImportClient.ts`: typed browser API client and response validation.
- Create `src/features/dictation/DictationImportPanel.tsx`: automatic-link preview/confirm UI plus the existing manual fallback form.
- Modify `src/features/dictation/DictationLibrary.tsx`: delegate import UI and merge saved lessons into the visible library.
- Modify `src/styles.css`: Study Zone-consistent preview, loading, and error states.
- Create `tests/unit/youtubeImportService.test.ts`, `tests/unit/youtubeImportPlugin.test.ts`, and `tests/unit/dictationImportPanel.test.tsx`.

---

### Task 1: Build the local YouTube import service

**Files:**
- Create: `scripts/youtube-import-service.mjs`
- Test: `tests/unit/youtubeImportService.test.ts`
- Reuse: `scripts/build-dictation-library.mjs`

**Interfaces:**
- Consumes: `segmentSentenceVtt(vtt)` and `segmentWordTimedVtt(vtt)` from `scripts/build-dictation-library.mjs`.
- Produces: `parseYoutubeUrl(value)`, `selectEnglishCaption(metadata)`, `importYoutubeUrl(value, dependencies?)`, and `YoutubeImportError`.
- `importYoutubeUrl` resolves to `{ lesson, durationSeconds, thumbnail, caption: { kind, language } }` where `lesson` conforms to `DictationLesson` JSON.

- [ ] **Step 1: Write failing URL and caption-selection tests**

```ts
import { describe, expect, it } from 'vitest';
import { parseYoutubeUrl, selectEnglishCaption } from '../../scripts/youtube-import-service.mjs';

it('canonicalizes supported YouTube URLs', () => {
  expect(parseYoutubeUrl('https://youtu.be/iG9CE55wbtY?t=20')).toEqual({
    videoId: 'iG9CE55wbtY',
    canonicalUrl: 'https://www.youtube.com/watch?v=iG9CE55wbtY',
  });
});

it('prefers manual English WebVTT over automatic captions', () => {
  expect(selectEnglishCaption({
    subtitles: { en: [{ ext: 'vtt', url: 'https://caption/manual' }] },
    automatic_captions: { en: [{ ext: 'vtt', url: 'https://caption/auto' }] },
  })).toMatchObject({ kind: 'manual', language: 'en', url: 'https://caption/manual' });
});
```

- [ ] **Step 2: Run the focused test and verify RED**

Run: `npm test -- --run tests/unit/youtubeImportService.test.ts`

Expected: FAIL because `scripts/youtube-import-service.mjs` does not exist.

- [ ] **Step 3: Implement URL validation and deterministic caption selection**

```js
export class YoutubeImportError extends Error {
  constructor(code, publicMessage) {
    super(publicMessage);
    this.code = code;
  }
}

export function parseYoutubeUrl(value) {
  const url = new URL(value);
  const host = url.hostname.replace(/^www\./, '');
  const videoId = host === 'youtu.be'
    ? url.pathname.slice(1).split('/')[0]
    : url.searchParams.get('v') ?? url.pathname.match(/^\/(?:embed|shorts)\/([\w-]{11})/)?.[1];
  if (!['youtube.com', 'youtube-nocookie.com', 'youtu.be'].includes(host) || !/^[\w-]{11}$/.test(videoId ?? ''))
    throw new YoutubeImportError('INVALID_URL', 'Hãy dán một URL video YouTube hợp lệ.');
  return { videoId, canonicalUrl: `https://www.youtube.com/watch?v=${videoId}` };
}
```

Caption selection order must be: manual `en`, manual `en-*`, automatic `en`, automatic `en-*`; inside one language choose `ext === 'vtt'`.

- [ ] **Step 4: Add failing service orchestration tests**

Use a fake process runner returning literal metadata JSON and a fake text fetcher returning controlled manual and rolling auto-caption VTT. Assert:

```ts
const result = await importYoutubeUrl('https://youtu.be/iG9CE55wbtY', {
  runYtDlp: async () => JSON.stringify(metadataFixture),
  fetchText: async () => manualVttFixture,
});
expect(result.lesson).toMatchObject({
  id: 'youtube-iG9CE55wbtY', source: 'youtube-import',
  youtubeId: 'iG9CE55wbtY', title: 'Fixture talk', speaker: 'Fixture channel',
  level: 'Tự chọn',
});
expect(result.lesson.segments[0]).toEqual({
  id: 'segment-1', startSeconds: 1, endSeconds: 3, text: 'Good morning.',
});
```

Also assert stable errors for `duration > 3600`, missing captions, empty/invalid VTT, and `ENOENT` from the process runner.

- [ ] **Step 5: Run the focused test and verify RED**

Run: `npm test -- --run tests/unit/youtubeImportService.test.ts`

Expected: FAIL because orchestration and error mapping are not implemented.

- [ ] **Step 6: Implement the minimal secure process and mapping flow**

Use `execFile` via `promisify`, with executable `process.env.YT_DLP_PATH || 'yt-dlp'` and exact arguments:

```js
['--dump-single-json', '--skip-download', '--no-playlist', '--no-warnings', '--', canonicalUrl]
```

Set `{ timeout: 45_000, maxBuffer: 2 * 1024 * 1024 }`. Create a request-scoped directory with `mkdtemp(join(tmpdir(), 'vocab-youtube-import-'))`, fetch only the selected caption URL with an abort timeout, write/read only `caption.vtt` inside that directory, and remove the directory recursively in `finally`. For manual captions call `segmentSentenceVtt`; for automatic captions call `segmentWordTimedVtt`. Filter non-speech-only segments, round timestamps to milliseconds, attach sequential IDs, and validate ordered non-overlapping ranges before returning browser-safe data. Map executable `ENOENT` to `YT_DLP_MISSING`, timeout to `IMPORT_TIMEOUT`, duration to `VIDEO_TOO_LONG`, and unavailable caption to `NO_ENGLISH_CAPTIONS`.

- [ ] **Step 7: Run focused tests and verify GREEN**

Run: `npm test -- --run tests/unit/youtubeImportService.test.ts`

Expected: all service tests PASS without network access.

- [ ] **Step 8: Commit the service slice**

```bash
git add scripts/youtube-import-service.mjs tests/unit/youtubeImportService.test.ts
git commit -m "feat: add local youtube import service"
```

---

### Task 2: Expose a safe Vite-only import endpoint

**Files:**
- Create: `scripts/youtube-import-vite-plugin.mjs`
- Modify: `vite.config.ts`
- Test: `tests/unit/youtubeImportPlugin.test.ts`

**Interfaces:**
- Consumes: `importYoutubeUrl(url)` from Task 1.
- Produces: `youtubeImportPlugin({ importer? } = {})`, registered at `POST /api/youtube-import`.
- Success response: HTTP 200 with the preview object. Error response: `{ error: { code, message } }`.

- [ ] **Step 1: Write failing middleware tests**

Construct the plugin with an injected importer, capture its middleware handler through a fake Vite server, and invoke it with in-memory request/response doubles. Cover:

```ts
expect(await postJson(handler, { url: 'https://youtu.be/iG9CE55wbtY' })).toMatchObject({
  status: 200,
  body: { lesson: { youtubeId: 'iG9CE55wbtY' } },
});
expect((await postJson(handler, {})).status).toBe(400);
expect((await invoke(handler, { method: 'GET' })).status).toBe(405);
```

Start one deferred import, invoke a second request, and assert HTTP 429 with code `IMPORT_BUSY`. Send a body over 2 KiB and assert HTTP 413.

- [ ] **Step 2: Run the endpoint test and verify RED**

Run: `npm test -- --run tests/unit/youtubeImportPlugin.test.ts`

Expected: FAIL because the plugin does not exist.

- [ ] **Step 3: Implement the middleware adapter**

The plugin must register exactly `/api/youtube-import`, accept POST JSON only, read at most 2,048 bytes, require a string `url`, set `Content-Type: application/json; charset=utf-8`, and keep a module-closure `active` boolean reset in `finally`. Known `YoutubeImportError` values preserve their public code/message; all other failures return HTTP 502 with `IMPORT_FAILED` and `Không thể lấy phụ đề video lúc này.`

- [ ] **Step 4: Register the plugin in Vite**

```ts
import { youtubeImportPlugin } from './scripts/youtube-import-vite-plugin.mjs';

plugins: [react(), imageSearchProxy, youtubeImportPlugin(), VitePWA(/* existing config */)]
```

- [ ] **Step 5: Run endpoint tests and build**

Run: `npm test -- --run tests/unit/youtubeImportPlugin.test.ts && npm run build`

Expected: endpoint tests PASS and TypeScript/Vite build exits 0.

- [ ] **Step 6: Commit the endpoint slice**

```bash
git add scripts/youtube-import-vite-plugin.mjs tests/unit/youtubeImportPlugin.test.ts vite.config.ts
git commit -m "feat: expose local youtube import endpoint"
```

---

### Task 3: Add preview-and-confirm import UI

**Files:**
- Create: `src/features/dictation/youtubeImportClient.ts`
- Create: `src/features/dictation/DictationImportPanel.tsx`
- Modify: `src/features/dictation/DictationLibrary.tsx`
- Modify: `src/styles.css`
- Test: `tests/unit/dictationImportPanel.test.tsx`

**Interfaces:**
- Produces: `requestYoutubeImport(url, signal?)`, `YoutubeImportPreview`, and `<DictationImportPanel onSaved onClose />`.
- Consumes: `saveImportedLesson(lesson)`, `parseTimedTranscript`, and the Task 2 endpoint.
- `onSaved(lesson: DictationLesson)` immediately inserts the confirmed lesson into the library state.

- [ ] **Step 1: Write failing automatic-import component tests**

Mock only `requestYoutubeImport`, not the component. Assert the real UI behavior:

```tsx
render(<DictationImportPanel onSaved={onSaved} onClose={() => undefined} />);
await user.type(screen.getByLabelText('URL YouTube'), 'https://youtu.be/iG9CE55wbtY');
await user.click(screen.getByRole('button', { name: 'Lấy thông tin video' }));
expect(await screen.findByText('Fixture talk')).toBeVisible();
expect(screen.getByText('12 câu luyện')).toBeVisible();
expect(onSaved).not.toHaveBeenCalled();
await user.click(screen.getByRole('button', { name: 'Lưu vào thư viện' }));
expect(onSaved).toHaveBeenCalledWith(previewFixture.lesson);
```

Add cases for a disabled loading button, public error message, retry, and expanding **Nhập transcript thủ công**. In the manual case, paste a literal VTT fixture and assert the saved lesson remains `source: 'youtube-import'`.

- [ ] **Step 2: Run the component test and verify RED**

Run: `npm test -- --run tests/unit/dictationImportPanel.test.tsx`

Expected: FAIL because the panel and client do not exist.

- [ ] **Step 3: Implement the typed API client**

```ts
export async function requestYoutubeImport(url: string, signal?: AbortSignal): Promise<YoutubeImportPreview> {
  const response = await fetch('/api/youtube-import', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }), signal,
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body?.error?.message ?? 'Không thể lấy phụ đề video lúc này.');
  validateLesson(body.lesson);
  return body as YoutubeImportPreview;
}
```

Define the preview type explicitly with lesson, duration, thumbnail, and caption provenance. Reject malformed success payloads with the same safe fallback message.

- [ ] **Step 4: Implement the panel and preserve manual fallback**

Automatic import is the default surface: URL input, `Lấy thông tin video`, loading state, and preview card containing unmodified thumbnail, title, channel, formatted duration, `Phụ đề thủ công` or `Phụ đề tự động`, sentence count, and the first three sentence/time ranges. `Lưu vào thư viện` calls `saveImportedLesson` and then `onSaved`. A secondary disclosure button reveals the existing title/URL/format/transcript controls and parser.

- [ ] **Step 5: Replace the inline form in the library**

Render `<DictationImportPanel>` when `importOpen`. Its `onSaved` callback must replace any existing lesson with the same ID, append the saved lesson, close the panel, and make the `Tự chọn` group visible without a reload.

- [ ] **Step 6: Add Study Zone styling**

Use existing `card`, `pill`, `solid-button`, `quiet-button`, border, radius, and typography tokens. Keep the preview at two columns on desktop and one column under 700px. Show loading within the action button; do not add a modal or new page.

- [ ] **Step 7: Run component tests and build**

Run: `npm test -- --run tests/unit/dictationImportPanel.test.tsx tests/unit/transcriptImport.test.ts && npm run build`

Expected: all focused tests PASS and production build exits 0.

- [ ] **Step 8: Commit the UI slice**

```bash
git add src/features/dictation/DictationImportPanel.tsx src/features/dictation/youtubeImportClient.ts src/features/dictation/DictationLibrary.tsx src/styles.css tests/unit/dictationImportPanel.test.tsx
git commit -m "feat: import dictation lessons from youtube links"
```

---

### Task 4: Normalize all dictation chunks around ten words

**Files:**
- Modify: `scripts/build-dictation-library.mjs`
- Modify: `scripts/youtube-import-service.mjs`
- Modify: `public/data/dictation/ted-lessons.json`
- Test: `tests/unit/dictationVttSegmenter.test.ts`
- Test: `tests/unit/dictationLibraryData.test.ts`
- Test: `tests/unit/youtubeImportService.test.ts`

**Interfaces:**
- Produces: `normalizeDictationChunkLengths(segments, { targetWords: 10, preferredMinWords: 7, preferredMaxWords: 12, hardMaxWords: 15 })`.
- Consumed by: curated library generation and `importYoutubeUrl` before returning any preview.

- [ ] **Step 1: Write failing chunk-length tests**

Use literal timed segments. Assert a six-word natural sentence remains unchanged, a 20-word sentence becomes two ordered chunks near ten words, punctuation nearest word ten wins over a blind cut, every produced chunk has at most 15 words, text words remain in exact order, and timestamp ranges remain ordered and cover the original range.

```ts
const normalized = normalizeDictationChunkLengths([{
  startSeconds: 10, endSeconds: 20,
  text: 'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.'
}]);
expect(normalized.map(item => item.text.split(/\s+/).length)).toEqual([10, 10]);
expect(normalized[0].startSeconds).toBe(10);
expect(normalized.at(-1)?.endSeconds).toBe(20);
```

- [ ] **Step 2: Run focused tests and verify RED**

Run: `npm test -- --run tests/unit/dictationVttSegmenter.test.ts tests/unit/dictationLibraryData.test.ts`

Expected: FAIL because the normalizer does not exist and curated data still contains chunks over 15 words.

- [ ] **Step 3: Implement balanced, meaning-aware splitting**

For input with at most 15 words, return it unchanged. For longer input, choose the number of chunks as `Math.ceil(wordCount / 12)`, balance desired sizes around 10, and search within the 7–12 window for the closest boundary ending in comma, semicolon, colon, dash, or sentence punctuation. Fall back to the balanced desired size. Preserve every token exactly once and interpolate each new timestamp from cumulative word offsets across the original duration. Never overlap ranges or create zero-duration chunks.

- [ ] **Step 4: Apply normalization to both ingestion paths**

Call the normalizer after raw VTT segmentation in `buildLibrary` and in `importYoutubeUrl`. Regenerate `public/data/dictation/ted-lessons.json`; do not hand-edit lesson text or timestamps.

- [ ] **Step 5: Run focused tests and regenerate the catalog**

Run: `npm test -- --run tests/unit/dictationVttSegmenter.test.ts tests/unit/dictationLibraryData.test.ts && npm run build:dictation-library`

Expected: tests PASS; every curated chunk contains at most 15 words.

- [ ] **Step 6: Commit the segmentation slice**

```bash
git add scripts/build-dictation-library.mjs public/data/dictation/ted-lessons.json tests/unit/dictationVttSegmenter.test.ts tests/unit/dictationLibraryData.test.ts
git commit -m "feat: keep dictation chunks near ten words"
```

---

### Task 5: Verify local integration and failure recovery

**Files:**
- Modify: `package.json`
- Modify: `docs/superpowers/specs/2026-08-30-local-youtube-import-design.md`
- Modify: `docs/superpowers/specs/2026-08-30-local-youtube-import-design.vi.md`

**Interfaces:**
- Consumes the complete Task 1–3 flow.
- Produces a repeatable `npm run check:youtube-import` prerequisite check and verified local UX.

- [ ] **Step 1: Add a prerequisite command**

Add:

```json
"check:youtube-import": "yt-dlp --version"
```

The UI error for a missing executable must mention `brew install yt-dlp` on macOS without attempting installation automatically.

- [ ] **Step 2: Verify the local dependency**

Run: `npm run check:youtube-import`

Expected: exits 0 and prints an installed `yt-dlp` version. If missing, stop and request approval before installing it.

- [ ] **Step 3: Run one real local import**

Start the app with `npm run dev`, import `https://www.youtube.com/watch?v=Hi8Z1aQT3Lw`, and verify: metadata preview appears; the selected English caption source is visible; sentence timestamps are ordered; saving adds a `Tự chọn` card; opening the card starts at segment 1; deleting removes only the imported copy.

- [ ] **Step 4: Verify failure recovery**

Try a valid public YouTube URL without English captions and confirm the UI keeps the link, displays the safe `NO_ENGLISH_CAPTIONS` message, and exposes the manual transcript fallback. Submit an invalid URL and confirm no request is sent after client validation.

- [ ] **Step 5: Run the full verification gate**

Run: `npm test && npm run build`

Expected: all test files PASS with zero failed tests; TypeScript/Vite build exits 0.

- [ ] **Step 6: Record verification evidence in both specs**

Append a dated **Verification** section containing the installed `yt-dlp` version, exact test counts, build result, the manually imported video ID, selected caption type, and generated sentence count. Do not write estimated values.

- [ ] **Step 7: Commit verification artifacts**

```bash
git add package.json package-lock.json docs/superpowers/specs/2026-08-30-local-youtube-import-design.md docs/superpowers/specs/2026-08-30-local-youtube-import-design.vi.md
git commit -m "docs: verify local youtube link import"
```
