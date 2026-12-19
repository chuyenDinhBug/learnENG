# Flashcard Review Completion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver a reliable, fully functional flashcard review session with FSRS scheduling, real session statistics, in-place learning resources, and keyboard example navigation.

**Architecture:** Keep scheduling rules pure in `src/domain`, persist reviews, logs, media links and session state through Dexie, and pass a compact `ReviewSession` view model into the flashcard UI. The app shell owns session lifecycle; focused components render the card, resource panels, completion state and statistics from persisted data.

**Tech Stack:** React, TypeScript, Dexie, ts-fsrs, Vitest, Vite PWA.

**Spec:** `specs/001-english-study-app/spec.md` (plus agreed flashcard-review scope in the 2026-08-29 conversation).

## Global Constraints

- Keep all learning resources inside the current app view; do not open a new browser tab.
- A word becomes learned only after the learner rates it; starting, skipping or exiting must not create a review record.
- Use FSRS as the scheduling source of truth and store every rating locally.
- Use test-first changes for pure session, persistence and presentation behavior.
- Preserve the existing Study Zone visual language and local-only data model.

---

### Task 1: Session state and queue semantics

**Files:**
- Create: `src/domain/reviewSession.ts`
- Modify: `src/domain/reviewQueue.ts`
- Modify: `tests/unit/reviewQueue.test.ts`
- Create: `tests/unit/reviewSession.test.ts`

**Interfaces:**
- Produces `createReviewSession(ids, mode, startedAt)`, `advanceSession(session, wordId, rating)` and `skipSessionCard(session, wordId)`.
- Produces session counters `{ total, completed, again, skipped, startedAt }` used by the UI.

- [ ] **Step 1: Write failing queue/session tests** for Again requeueing, Hard/Good/Easy completion, skip keeping the card unreviewed, and computed progress.
- [ ] **Step 2: Run `npm test -- tests/unit/reviewSession.test.ts tests/unit/reviewQueue.test.ts`** and confirm the new session tests fail because the module is absent.
- [ ] **Step 3: Implement the pure immutable session reducer** with `learn`, `review`, and `browse` modes and no database dependency.
- [ ] **Step 4: Run the focused tests** and confirm they pass.

### Task 2: Persisted ratings, history and media links

**Files:**
- Modify: `src/repositories/db.ts`
- Create: `src/features/review/reviewRepository.ts`
- Create: `tests/unit/reviewRepository.test.ts`

**Interfaces:**
- Produces `recordRating(wordId, rating, now)` returning the saved `Review` and `ReviewLog`.
- Produces `reviewHistory(wordId)`, `saveVisual(wordId, { url, alt })`, and `visualFor(wordId)`.

- [ ] **Step 1: Write failing repository tests** covering atomic rating/log persistence and visual URL storage.
- [ ] **Step 2: Run `npm test -- tests/unit/reviewRepository.test.ts`** and confirm the tests fail before implementation.
- [ ] **Step 3: Add a Dexie schema migration** for visual metadata and implement the repository transaction around `schedule` and `reviewLogs`.
- [ ] **Step 4: Run the focused tests** and confirm they pass.

### Task 3: Replace placeholder session UI with live view data

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/styles.css`
- Create: `src/features/review/SessionSummary.tsx`
- Create: `src/features/review/CardStats.tsx`
- Create: `tests/unit/sessionPresentation.test.ts`

**Interfaces:**
- `FlashcardSession` receives a `ReviewSession`, current `Review | undefined`, and rating/skip callbacks.
- `SessionSummary` renders the completion screen and can restart an appropriate next session or exit.

- [ ] **Step 1: Write failing presentation tests** for progress copy, real card stats and interval labels derived from a scheduled result.
- [ ] **Step 2: Run `npm test -- tests/unit/sessionPresentation.test.ts`** and confirm the new tests fail.
- [ ] **Step 3: Wire session reducers and repository calls into `App`**; replace every hard-coded card, progress, correct/incorrect, remaining, speed and card-history value.
- [ ] **Step 4: Render a completion summary** with rated, Again, skipped and elapsed results; do not write any progress on exit.
- [ ] **Step 5: Run focused tests** and confirm they pass.

### Task 4: Learning resources in the current view

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/styles.css`
- Create: `src/features/review/resourceUrls.ts`
- Create: `tests/unit/resourceUrls.test.ts`

**Interfaces:**
- Produces `youGlishEmbedUrl(lemma)` and `isSafeMediaUrl(value)`.
- Inline panels expose extended meaning/examples, a YouGlish iframe, and a visual URL form that persists safely.

- [ ] **Step 1: Write failing URL tests** for encoded YouGlish embed URLs and allowed HTTPS image/GIF URL validation.
- [ ] **Step 2: Run `npm test -- tests/unit/resourceUrls.test.ts`** and confirm they fail before implementation.
- [ ] **Step 3: Implement the resource URL helpers and inline panels**; render saved image/GIF when supplied and preserve no-new-tab behavior.
- [ ] **Step 4: Run focused tests** and confirm they pass.

### Task 5: Example navigation and keyboard accessibility

**Files:**
- Create: `src/domain/exampleCarousel.ts`
- Modify: `src/App.tsx`
- Modify: `tests/unit/wordPresentation.test.ts`
- Create: `tests/unit/exampleCarousel.test.ts`

**Interfaces:**
- Produces `nextExampleIndex(index, total)` and `previousExampleIndex(index, total)`.
- `ExampleCarousel` accepts left/right keyboard commands only while a session is active and does not intercept typing in form controls.

- [ ] **Step 1: Write failing tests** for wraparound next/previous indices, including one-example input.
- [ ] **Step 2: Run `npm test -- tests/unit/exampleCarousel.test.ts`** and confirm they fail before implementation.
- [ ] **Step 3: Implement index helpers and use them for arrow buttons, dots and session-level ←/→ keys**; keep Space and 1–4 behavior unchanged.
- [ ] **Step 4: Run focused tests** and confirm they pass.

### Task 6: Integrate and verify

**Files:**
- Modify: `docs/superpowers/plans/2026-08-29-flashcard-review-completion.md`

- [ ] **Step 1: Run the full unit suite:** `npm test`.
- [ ] **Step 2: Build the production application:** `npm run build`.
- [ ] **Step 3: Manually verify in the local app:** start new session, exit without rating, rate all four outcomes, skip, reopen, navigate examples by buttons and keyboard, save a visual URL, and open the in-app video panel.
- [ ] **Step 4: Mark completed checkboxes and report verified behavior.**
