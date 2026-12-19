# Tasks: English Study App

**Input**: `spec.md`, `plan.md`, `research.md`, `data-model.md`, `contracts/ui-contracts.md`

## Phase 1: Setup

- [X] T001 Initialize React, TypeScript, and Vite project in package.json
- [ ] T002 [P] Configure linting, formatting, and TypeScript checks in eslint.config.js and tsconfig.json
- [X] T003 [P] Configure Vitest and React Testing Library in vite.config.ts and src/test/setup.ts
- [ ] T004 [P] Configure Playwright browser tests in playwright.config.ts
- [X] T005 Create the source directory layout from plan.md under src/

## Phase 2: Foundational

- [ ] T006 Extract Study Zone tokens/primitives and implement light/dark themes, fonts, rail/tabbar, cards, pills, rings, and bars in src/styles/ and tests/e2e/visual.baseline.md
- [ ] T007 Implement SPA shell, desktop rail, mobile tabbar, theme setting, and accessible focus styles in src/app/App.tsx and src/app/AppShell.tsx
- [ ] T008 [P] Define shared domain entities and validation types in src/domain/entities.ts
- [X] T009 [P] Implement IndexedDB schema, migrations, and repositories in src/repositories/db.ts and src/repositories/
- [ ] T010 Implement versioned JSON export/import with destructive-action confirmation in src/repositories/backup.ts and src/features/settings/BackupPanel.tsx
- [ ] T011 [P] Implement reusable same-route modal/drawer, Escape close, focus return, and source-panel state UI in src/components/OverlayPanel.tsx
- [ ] T012 Add foundational unit/component tests for storage, themes, and panel accessibility in tests/unit/ and tests/component/

## Phase 3: User Story 1 - Review a vocabulary deck (Priority: P1) 🎯 MVP

**Goal**: Review due Oxford words in a native flashcard experience and persist FSRS progress.

**Independent Test**: Complete ten due cards by keyboard, reload, and observe the correct persisted next-due queue.

- [ ] T013 [US1] Create Oxford and native-learning ingestion/translation pipelines in scripts/build-oxford-list.mts and scripts/build-learning-content.mts
- [ ] T014 [US1] Validate count, stable IDs, CEFR/POS, provenance, and native fields; generate public/data/oxford-3000.json and public/data/oxford-3000.manifest.json
- [ ] T015 [P] [US1] Implement deterministic FSRS scheduling and review-log updates in src/domain/scheduler.ts
- [X] T016 [P] [US1] Add scheduler reference-case tests in tests/unit/scheduler.test.ts
- [X] T017 [US1] Implement due-card query, review transaction, and progress summary in src/features/review/reviewRepository.ts
- [ ] T018 [US1] Build the study-home due summary, progress ring, streak/accuracy, and start action in src/features/review/StudyHome.tsx
- [ ] T019 [US1] Build focused native flashcard front/back, interval-labelled ratings, keyboard shortcuts, and exit action in src/features/review/FlashcardSession.tsx
- [ ] T020 [US1] Add native Learning detail for UK/US IPA/audio, senses, English examples + Vietnamese meanings, image state, provenance, and Usage-panel entry in src/features/catalogue/WordDetail.tsx
- [ ] T021 [US1] Add review/native-content component and end-to-end tests for reload, keyboard ratings, no-due, missing-content fallback, and no-new-tab behavior in tests/component/review.test.tsx and tests/e2e/review.spec.ts

## Phase 4: User Story 2 - Learn vocabulary in context (Priority: P2)

**Goal**: Read Vietnamese-led passages with highlighted English words and send recall outcomes to the same queue.

**Independent Test**: Complete one passage, inspect a word without losing position, submit recall, and see the word's review state update.

- [ ] T022 [P] [US2] Implement passage entities, versioned seed passage, repository, and linked-word validation in src/features/reading/passageRepository.ts and public/data/passages.json
- [ ] T023 [P] [US2] Implement readable serif passage layout, bilingual word highlight, and inline word popover in src/features/reading/ContextualReader.tsx
- [ ] T024 [US2] Implement word-selection recall submission through the shared review transaction in src/features/reading/PassageReview.tsx
- [ ] T025 [US2] Add reading position, popover, and schedule-update tests in tests/component/reading.test.tsx and tests/e2e/reading.spec.ts

## Phase 5: User Story 3 - Practise dictation from media (Priority: P2)

**Goal**: Complete YouTube/audio dictation with cloze or sentence mode and three typing styles.

**Independent Test**: Complete both modes with free typing, khung từ/word-bank, and first-letter hints; confirm normalization and diff feedback.

- [ ] T026 [P] [US3] Implement transcript/segment repositories plus reviewed YouTube/audio seed exercises in src/features/dictation/dictationRepository.ts and public/data/dictation/exercises.json
- [X] T027 [P] [US3] Implement answer normalization, cloze evaluation, sentence diff, and feedback tokens in src/domain/dictationEvaluator.ts
- [X] T028 [P] [US3] Add evaluator tests for contractions, numbers, repeated words, case, and punctuation in tests/unit/dictationEvaluator.test.ts
- [ ] T029 [US3] Implement embedded media controls and source/transcript readiness state in src/features/dictation/MediaPlayer.tsx
- [ ] T030 [US3] Implement separate cloze and sentence flows plus free/word-bank/first-letter controls in src/features/dictation/DictationPractice.tsx
- [ ] T031 [US3] Implement in-context comparison, per-blank feedback, and restart-on-setting-change behavior in src/features/dictation/DictationResult.tsx
- [ ] T032 [US3] Add component and end-to-end tests for both modes, all hint styles, and failed media in tests/component/dictation.test.tsx and tests/e2e/dictation.spec.ts

## Phase 6: User Story 4 - Browse and attach visual vocabulary aids (Priority: P3)

**Goal**: Associate a remote image/GIF URL with a word without storing media binaries.

**Independent Test**: Select, replace, remove, then revisit a word and confirm its visual state persists.

- [ ] T033 [P] [US4] Implement Unsplash/Tenor media-provider adapters, URL/alt-text validation, attribution, and manual-URL fallback in src/features/enrichments/mediaProvider.ts
- [ ] T034 [US4] Implement in-app media search, selected-media preview, replace/remove confirmation, and empty/error fallback in src/features/enrichments/VisualMediaPanel.tsx
- [ ] T035 [US4] Add visual-selection persistence and inaccessible-media tests in tests/component/visualMedia.test.tsx

## Phase 7: User Story 5 - Hear a word used in real-world video (Priority: P3)

**Goal**: Watch YouGlish clips in the current flashcard, without navigation or video storage.

**Independent Test**: Open a word's panel, play a clip, change accent/speed, move clips, close with Escape, and return to the unchanged flashcard.

- [ ] T036 [P] [US5] Implement YouGlish loader/provider adapter and available/empty/error states in src/features/enrichments/youglishProvider.ts
- [ ] T037 [US5] Implement the native Usage in Real Life panel with accent, speed, previous/next, caption, close, and attribution in src/features/enrichments/UsageClipPanel.tsx
- [ ] T038 [US5] Add in-place YouGlish panel and failure-resilience tests in tests/component/usageClips.test.tsx and tests/e2e/usageClips.spec.ts

## Phase 8: Dictionary detail and cross-cutting polish

- [ ] T039 Implement the passive Cambridge Source tab beside existing native Learning detail in src/features/enrichments/DictionaryPanel.tsx
- [ ] T040 Implement bounded frame timeout, canonical slug mapping, source metadata, blocked state, and no-navigation guarantee in src/features/enrichments/cambridgeProvider.ts
- [ ] T041 Implement native-content provenance/translation labels in src/features/catalogue/ExampleMeaning.tsx
- [ ] T042 Add mocked dictionary panel tests for close/Escape, blocked frame, native tab, and no-new-tab behavior in tests/component/dictionary.test.tsx and tests/e2e/dictionary.spec.ts
- [ ] T043 [P] Add PWA precache, first-run seed/migration, offline panel fallback, and update UX in vite.config.ts and src/app/serviceWorker.ts
- [ ] T044 [P] Run axe accessibility coverage and responsive visual checks against the Study Zone reference in tests/e2e/accessibility.spec.ts and tests/e2e/visual.spec.ts
- [ ] T045 Run the end-to-end scenarios in quickstart.md and document results in specs/001-english-study-app/quickstart.md

## Dependencies & Execution Order

`Setup → Foundational → US1 (MVP) → US2 and US3 → US4 and US5 → dictionary/polish`.

US2 and US3 can start after Foundational; US4 and US5 can start after US1's catalogue/flashcard work.
T013–T016, T022–T023, T026–T028, T033, and T036 can run in parallel within their phases.

## Implementation Strategy

Deliver and validate US1 first. Then add reading and dictation as independent increments, followed by
visual media and usage clips. Complete dictionary dual-mode, PWA, accessibility, and quickstart
validation last. Every task uses the required checkbox, ID, path, and user-story labels.
