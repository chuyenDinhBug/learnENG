# TED-first Dictation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an in-app, sequential sentence dictation experience for curated TED/TED-Ed lessons and user-imported YouTube lessons, then leave a validated import boundary for BBC.

**Architecture:** Lesson content is a local JSON catalog with ordered, timestamped segments. Pure domain functions validate and parse transcript input, normalize answers, build mode-specific display data, and calculate score. Dexie persists imported lessons and segment progress; focused React views render the Study Zone library and active lesson without navigating to a new page.

**Tech Stack:** React, TypeScript, Vite, Vitest, Dexie, YouTube IFrame Player API, browser local storage/IndexedDB.

**Spec:** `docs/superpowers/specs/2026-08-30-ted-dictation-design.md`

## Global Constraints

- Keep the dictation experience inside the existing application; never open a separate browser page.
- TED/TED-Ed is the only curated source in this phase; BBC ingestion is intentionally deferred.
- Never scrape YouTube captions at runtime; imported URLs require valid SRT, WebVTT, or timestamped pasted transcript.
- A segment is 3–12 seconds unless the curator explicitly marks it as an exception.
- Support free typing, word frames, first-letter hints, and independent ignore-case/ignore-punctuation scoring options.
- Persist only local user data; do not add a backend or API key.
- Use test-first development and keep the existing Study Zone design language.

---

### Task 1: Define validated lesson and answer domain contracts

**Files:**
- Create: `src/domain/dictation.ts`
- Create: `tests/unit/dictation.test.ts`

**Interfaces:**
- Produces `DictationLesson`, `DictationSegment`, `DictationMode`, `DictationSettings`, `validateLesson()`, `normalizeAnswer()`, `scoreAnswer()`, `createWordFrame()` and `createFirstLetterHint()`.
- Consumed by catalog loading, import parsing, repository persistence, and React views.

- [ ] **Step 1: Write failing validation and scoring tests**

```ts
import { describe, expect, it } from "vitest";
import { normalizeAnswer, scoreAnswer, validateLesson } from "../../src/domain/dictation";

it("rejects unordered and overlapping segments", () => {
  expect(() => validateLesson({ segments: [
    { id: "a", startSeconds: 4, endSeconds: 8, text: "First." },
    { id: "b", startSeconds: 7, endSeconds: 10, text: "Second." },
  ] })).toThrow(/overlap/i);
});

it("ignores selected capitalization and punctuation differences", () => {
  expect(scoreAnswer("Hello, TED!", "hello ted", { ignoreCase: true, ignorePunctuation: true })).toMatchObject({ correct: true });
});
```

- [ ] **Step 2: Run the unit test to verify failure**

Run: `npm test -- tests/unit/dictation.test.ts`

Expected: FAIL because `src/domain/dictation.ts` does not exist.

- [ ] **Step 3: Implement the pure domain module**

```ts
export type DictationMode = "free" | "word-frame" | "first-letter";
export type DictationSettings = { mode: DictationMode; ignoreCase: boolean; ignorePunctuation: boolean };
export type DictationSegment = { id: string; startSeconds: number; endSeconds: number; text: string };
export type DictationLesson = { id: string; source: "ted" | "youtube-import"; title: string; youtubeId: string; segments: DictationSegment[] };

export function validateLesson(lesson: Pick<DictationLesson, "segments">): void { /* reject empty, non-finite, non-increasing, overlapping and empty-text segments */ }
export function normalizeAnswer(value: string, settings: Pick<DictationSettings, "ignoreCase" | "ignorePunctuation">): string { /* trim and normalize */ }
export function scoreAnswer(expected: string, actual: string, settings: Pick<DictationSettings, "ignoreCase" | "ignorePunctuation">) { /* return correct plus token comparison */ }
```

- [ ] **Step 4: Run the focused tests**

Run: `npm test -- tests/unit/dictation.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit the domain contract**

```bash
git add src/domain/dictation.ts tests/unit/dictation.test.ts
git commit -m "feat: add dictation domain contracts"
```

### Task 2: Parse user-supplied timed transcripts safely

**Files:**
- Create: `src/features/dictation/transcriptImport.ts`
- Create: `tests/unit/transcriptImport.test.ts`

**Interfaces:**
- Consumes `DictationSegment` and `validateLesson` from `src/domain/dictation.ts`.
- Produces `parseTimedTranscript(input: string, format: "srt" | "vtt" | "timestamped"): DictationSegment[]` and `buildImportedLesson(input): DictationLesson`.

- [ ] **Step 1: Write failing import tests**

```ts
it("parses SRT into ordered timestamped segments", () => {
  const segments = parseTimedTranscript("1\n00:00:01,000 --> 00:00:04,000\nWelcome to TED.", "srt");
  expect(segments).toEqual([{ id: "segment-1", startSeconds: 1, endSeconds: 4, text: "Welcome to TED." }]);
});

it("rejects transcript text without a timestamp", () => {
  expect(() => parseTimedTranscript("Welcome to TED.", "timestamped")).toThrow(/timestamp/i);
});
```

- [ ] **Step 2: Run the focused test to verify failure**

Run: `npm test -- tests/unit/transcriptImport.test.ts`

Expected: FAIL because `transcriptImport.ts` does not exist.

- [ ] **Step 3: Implement SRT, WebVTT, and pasted `[mm:ss–mm:ss] text` parsers**

```ts
export function parseTimedTranscript(input: string, format: TranscriptFormat): DictationSegment[] {
  const segments = format === "srt" ? parseSrt(input) : format === "vtt" ? parseVtt(input) : parseTimestampedLines(input);
  validateLesson({ segments });
  return segments;
}
```

Reject blank text, invalid timestamps, intervals shorter than one second, overlapping intervals, and intervals longer than 30 seconds. Normalize whitespace but preserve the original punctuation in `text`.

- [ ] **Step 4: Run the focused tests**

Run: `npm test -- tests/unit/transcriptImport.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit the import parser**

```bash
git add src/features/dictation/transcriptImport.ts tests/unit/transcriptImport.test.ts
git commit -m "feat: parse timed dictation transcripts"
```

### Task 3: Add TED starter catalog and local persistence

**Files:**
- Create: `public/data/dictation/ted-lessons.json`
- Create: `src/features/dictation/dictationRepository.ts`
- Modify: `src/repositories/db.ts`
- Create: `tests/unit/dictationRepository.test.ts`

**Interfaces:**
- Consumes lesson contracts from Task 1 and parser output from Task 2.
- Produces `listDictationLessons()`, `saveImportedLesson()`, `loadDictationProgress()`, `saveDictationProgress()`.

- [ ] **Step 1: Write failing catalog and persistence tests**

```ts
it("merges the curated TED catalog with local imported lessons", async () => {
  await saveImportedLesson(importedLesson);
  await expect(listDictationLessons()).resolves.toEqual(expect.arrayContaining([
    expect.objectContaining({ source: "ted" }),
    expect.objectContaining({ source: "youtube-import" }),
  ]));
});

it("persists the active segment index separately for each lesson", async () => {
  await saveDictationProgress("ted-practice-effectively", { segmentIndex: 2, completedSegmentIds: ["segment-1", "segment-2"] });
  await expect(loadDictationProgress("ted-practice-effectively")).resolves.toMatchObject({ segmentIndex: 2 });
});
```

- [ ] **Step 2: Run the focused test to verify failure**

Run: `npm test -- tests/unit/dictationRepository.test.ts`

Expected: FAIL because the repository functions do not exist.

- [ ] **Step 3: Seed two short curated TED/TED-Ed lessons**

Use official TED transcript segments that have been manually verified for timestamp, each with an embedded YouTube video id, source URL, title, speaker, CEFR estimate, thumbnail, and 8–20 short segments. Do not include an entire talk transcript in the repository.

- [ ] **Step 4: Extend Dexie schema without changing vocabulary tables**

```ts
type DictationProgress = {
  lessonId: string;
  segmentIndex: number;
  completedSegmentIds: string[];
  updatedAt: string;
};
```

Add separate `dictationLessons` and `dictationProgress` stores. Use an additive schema version and migration-safe initialization.

- [ ] **Step 5: Run the focused tests**

Run: `npm test -- tests/unit/dictationRepository.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit catalog and persistence**

```bash
git add public/data/dictation/ted-lessons.json src/repositories/db.ts src/features/dictation/dictationRepository.ts tests/unit/dictationRepository.test.ts
git commit -m "feat: add TED dictation library and progress"
```

### Task 4: Build the sequential dictation session UI

**Files:**
- Create: `src/features/dictation/DictationSession.tsx`
- Create: `src/features/dictation/DictationControls.tsx`
- Create: `src/features/dictation/YouTubeSegmentPlayer.tsx`
- Create: `tests/unit/dictationSession.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/index.css`

**Interfaces:**
- Consumes `DictationLesson`, `scoreAnswer`, hint helpers, and repository APIs from Tasks 1 and 3.
- Produces a session callback `onExit(): void` and records segment progress only after a correct submission or explicit reveal-and-advance.

- [ ] **Step 1: Write failing interaction tests**

```tsx
it("keeps the learner on the active segment until a correct answer or explicit reveal", async () => {
  render(<DictationSession lesson={lesson} />);
  await userEvent.type(screen.getByRole("textbox"), "wrong answer");
  await userEvent.click(screen.getByRole("button", { name: /chấm/i }));
  expect(screen.getByText("Đoạn 1 / 2")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /xem đáp án/i }));
  await userEvent.click(screen.getByRole("button", { name: /đoạn tiếp/i }));
  expect(screen.getByText("Đoạn 2 / 2")).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the focused test to verify failure**

Run: `npm test -- tests/unit/dictationSession.test.tsx`

Expected: FAIL because the session component does not exist.

- [ ] **Step 3: Implement the player and session state machine**

Load the YouTube IFrame API once, seek to `startSeconds`, play, and pause at `endSeconds`. Replay restarts only the active segment. On player failure, retain the answer UI and show a retry/open-source link action without navigating automatically.

Render the current segment counter, replay control, mode controls, answer input, inline token feedback, reveal answer, previous/next controls, and a completed state. Keyboard shortcuts: Space replay when focus is outside the text field; Enter submits the answer.

- [ ] **Step 4: Apply Study Zone styles**

Use the existing typography, card surfaces, spacing, active-tab treatment, and responsive breakpoints. Place the video at the top and the focused answer card below it; do not show the transcript before reveal.

- [ ] **Step 5: Run focused tests**

Run: `npm test -- tests/unit/dictationSession.test.tsx`

Expected: PASS.

- [ ] **Step 6: Commit the session UI**

```bash
git add src/features/dictation src/App.tsx src/index.css tests/unit/dictationSession.test.tsx
git commit -m "feat: add sequential TED dictation session"
```

### Task 5: Build the library and URL/transcript import UI

**Files:**
- Create: `src/features/dictation/DictationLibrary.tsx`
- Create: `src/features/dictation/DictationImportForm.tsx`
- Create: `tests/unit/dictationImportForm.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/index.css`

**Interfaces:**
- Consumes `listDictationLessons`, `saveImportedLesson`, and `parseTimedTranscript`.
- Produces selected `DictationLesson` for `DictationSession`.

- [ ] **Step 1: Write failing import-form tests**

```tsx
it("does not save a YouTube URL without a valid timed transcript", async () => {
  render(<DictationImportForm onSaved={vi.fn()} />);
  await userEvent.type(screen.getByLabelText(/youtube/i), "https://www.youtube.com/watch?v=abc123def45");
  await userEvent.type(screen.getByLabelText(/transcript/i), "plain text only");
  await userEvent.click(screen.getByRole("button", { name: /thêm bài/i }));
  expect(screen.getByText(/timestamp/i)).toBeInTheDocument();
});
```

- [ ] **Step 2: Run the focused test to verify failure**

Run: `npm test -- tests/unit/dictationImportForm.test.tsx`

Expected: FAIL because the import form does not exist.

- [ ] **Step 3: Implement library and import flow**

Render TED lesson cards with source, CEFR, segment count, last progress, and a clear continue/start action. The import form validates canonical `youtube.com`, `youtu.be`, and `youtube-nocookie.com` video ids; it requires title and timed transcript; it offers SRT, VTT, and `[mm:ss–mm:ss]` format selection. Show a segment preview and exact validation message before saving.

- [ ] **Step 4: Wire in-app navigation**

Use the existing app view state to switch among dictation library, import panel, and session. Browser Back returns to the library and never marks unseen segments as complete.

- [ ] **Step 5: Run focused tests**

Run: `npm test -- tests/unit/dictationImportForm.test.tsx`

Expected: PASS.

- [ ] **Step 6: Commit library and import UI**

```bash
git add src/features/dictation src/App.tsx src/index.css tests/unit/dictationImportForm.test.tsx
git commit -m "feat: add dictation library and YouTube import"
```

### Task 6: Verify integrated TED dictation and document BBC handoff

**Files:**
- Modify: `docs/superpowers/specs/2026-08-30-ted-dictation-design.md`
- Modify: `README.md` (only if the repository already has one)

**Interfaces:**
- Verifies the public behavior from Tasks 1–5.

- [ ] **Step 1: Add regression cases for the complete user journey**

```tsx
it("imports a timed lesson, completes a segment with first-letter hints, persists progress, and resumes it", async () => {
  // import valid VTT -> open session -> choose first-letter mode -> submit -> reopen lesson -> assert progress
});
```

- [ ] **Step 2: Run all tests and production build**

Run: `npm test && npm run build`

Expected: all unit tests pass and Vite emits a production build without errors.

- [ ] **Step 3: Manually validate the local TED experience**

Run: `npm run dev -- --host 127.0.0.1`

Check a curated TED card, segment replay boundaries, each answer mode, normalization switches, reveal/advance behavior, persisted progress after refresh, invalid import handling, and browser Back behavior.

- [ ] **Step 4: Record the BBC handoff**

Add a short deferred-section note: BBC requires an offline importer that accepts a locally supplied audio file plus official transcript, runs `whisper.cpp` for candidate segments, uses similarity matching, and exposes only low-confidence segments for review. This phase must not add BBC content or a runtime transcription dependency.

- [ ] **Step 5: Commit verification documentation**

```bash
git add docs/superpowers/specs/2026-08-30-ted-dictation-design.md README.md
git commit -m "docs: record TED dictation verification and BBC handoff"
```

## Plan self-review

- Spec coverage: Tasks 1–5 cover curated TED, imported YouTube, timestamp validation, sequential segments, all four scoring settings, local progress, no-new-page navigation, and Study Zone UI. Task 6 records the explicit BBC boundary.
- Placeholder scan: no deferred implementation appears within TED scope; BBC is intentionally excluded and has a concrete follow-up contract.
- Type consistency: `DictationLesson`, `DictationSegment`, `DictationSettings`, parser output, repository methods, and session props are defined in Task 1 and reused consistently.
