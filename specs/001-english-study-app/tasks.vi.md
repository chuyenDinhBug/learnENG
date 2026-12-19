# Task: Ứng dụng học tiếng Anh

**Bản nguồn**: [tasks.md](tasks.md). Tài liệu này phản chiếu task English để review.

## Phase 1: Setup

- [X] T001 Khởi tạo React, TypeScript và Vite trong package.json
- [ ] T002 [P] Cấu hình lint, format và TypeScript trong eslint.config.js và tsconfig.json
- [X] T003 [P] Cấu hình Vitest/React Testing Library trong vite.config.ts và src/test/setup.ts
- [ ] T004 [P] Cấu hình Playwright trong playwright.config.ts
- [X] T005 Tạo cấu trúc source trong src/

## Phase 2: Nền tảng

- [ ] T006 Trích token/primitive Study Zone và tạo theme, rail/tabbar, card/pill/ring/bar trong src/styles/ và tests/e2e/visual.baseline.md
- [ ] T007 Tạo SPA shell, rail desktop, tabbar mobile, theme và focus trong src/app/App.tsx và src/app/AppShell.tsx
- [ ] T008 [P] Định nghĩa entity/validation dùng chung trong src/domain/entities.ts
- [X] T009 [P] Tạo IndexedDB schema, migration và repository trong src/repositories/db.ts và src/repositories/
- [ ] T010 Tạo export/import JSON và xác nhận xoá trong src/repositories/backup.ts và src/features/settings/BackupPanel.tsx
- [ ] T011 [P] Tạo modal/drawer cùng route, Escape và trạng thái panel trong src/components/OverlayPanel.tsx
- [ ] T012 Thêm test storage, theme và panel accessibility trong tests/unit/ và tests/component/

## Phase 3: User Story 1 - Ôn bộ từ (P1, MVP)

- [ ] T013 [US1] Tạo pipeline ingest Oxford + nội dung Học/dịch trong scripts/build-oxford-list.mts và scripts/build-learning-content.mts
- [ ] T014 [US1] Kiểm tra số lượng/ID/CEFR/POS/provenance/native fields; sinh public/data/oxford-3000.json và public/data/oxford-3000.manifest.json
- [ ] T015 [P] [US1] Tạo FSRS scheduler và review log trong src/domain/scheduler.ts
- [X] T016 [P] [US1] Thêm test reference case scheduler trong tests/unit/scheduler.test.ts
- [X] T017 [US1] Tạo due query, review transaction và progress summary trong src/features/review/reviewRepository.ts
- [ ] T018 [US1] Tạo study home/progress ring/streak/start trong src/features/review/StudyHome.tsx
- [ ] T019 [US1] Tạo flashcard native, interval rating, phím tắt và exit trong src/features/review/FlashcardSession.tsx
- [ ] T020 [US1] Tạo tab Học native có IPA/audio UK-US, sense, ví dụ + nghĩa Việt, ảnh, provenance và Usage entry trong src/features/catalogue/WordDetail.tsx
- [ ] T021 [US1] Test review/nội dung native/reload/bàn phím/no-due/fallback/no-new-tab trong tests/component/review.test.tsx và tests/e2e/review.spec.ts

## Phase 4: User Story 2 - Học theo ngữ cảnh (P2)

- [ ] T022 [P] [US2] Tạo passage entity, seed có version và repository trong src/features/reading/passageRepository.ts và public/data/passages.json
- [ ] T023 [P] [US2] Tạo passage serif/highlight/popover trong src/features/reading/ContextualReader.tsx
- [ ] T024 [US2] Gửi recall qua review transaction trong src/features/reading/PassageReview.tsx
- [ ] T025 [US2] Test vị trí đọc/popover/lịch ôn trong tests/component/reading.test.tsx và tests/e2e/reading.spec.ts

## Phase 5: User Story 3 - Dictation (P2)

- [ ] T026 [P] [US3] Tạo transcript/segment repository cùng YouTube/audio seed đã review trong src/features/dictation/dictationRepository.ts và public/data/dictation/exercises.json
- [X] T027 [P] [US3] Tạo normalization, cloze, diff và feedback trong src/domain/dictationEvaluator.ts
- [X] T028 [P] [US3] Test evaluator trong tests/unit/dictationEvaluator.test.ts
- [ ] T029 [US3] Tạo media control/source state trong src/features/dictation/MediaPlayer.tsx
- [ ] T030 [US3] Tạo cloze/sentence và tự do/khung từ/chữ đầu trong src/features/dictation/DictationPractice.tsx
- [ ] T031 [US3] Tạo kết quả inline/per-blank/restart trong src/features/dictation/DictationResult.tsx
- [ ] T032 [US3] Test dictation trong tests/component/dictation.test.tsx và tests/e2e/dictation.spec.ts

## Phase 6: User Story 4 - Minh hoạ (P3)

- [ ] T033 [P] [US4] Tạo adapter Unsplash/Tenor, validation/attribution và fallback URL trong src/features/enrichments/mediaProvider.ts
- [ ] T034 [US4] Tạo media search/preview/replace/remove/empty-error trong src/features/enrichments/VisualMediaPanel.tsx
- [ ] T035 [US4] Test persistence/lỗi media trong tests/component/visualMedia.test.tsx

## Phase 7: User Story 5 - Video thực tế (P3)

- [ ] T036 [P] [US5] Tạo YouGlish adapter trong src/features/enrichments/youglishProvider.ts
- [ ] T037 [US5] Tạo Usage panel trong src/features/enrichments/UsageClipPanel.tsx
- [ ] T038 [US5] Test panel/resilience trong tests/component/usageClips.test.tsx và tests/e2e/usageClips.spec.ts

## Phase 8: Từ điển & hoàn thiện

- [ ] T039 Tạo tab Nguồn Cambridge thụ động cạnh tab Học native trong src/features/enrichments/DictionaryPanel.tsx
- [ ] T040 Tạo timeout frame, slug mapping, metadata, blocked/no-navigation trong src/features/enrichments/cambridgeProvider.ts
- [ ] T041 Tạo nhãn provenance/trạng thái dịch native trong src/features/catalogue/ExampleMeaning.tsx
- [ ] T042 Test mock DictionaryPanel close/Escape/blocked/native/no-new-tab trong tests/component/dictionary.test.tsx và tests/e2e/dictionary.spec.ts
- [ ] T043 [P] Tạo PWA precache, seed/migration, fallback offline và update UX trong vite.config.ts và src/app/serviceWorker.ts
- [ ] T044 [P] Thêm axe/responsive visual test trong tests/e2e/accessibility.spec.ts và tests/e2e/visual.spec.ts
- [ ] T045 Chạy quickstart và ghi kết quả trong specs/001-english-study-app/quickstart.md

## Thứ tự

`Setup → Nền tảng → US1 → US2/US3 → US4/US5 → từ điển/hoàn thiện`. MVP là US1; US2/US3 chạy sau nền
tảng, US4/US5 sau catalogue/flashcard. Task có `[P]` có thể chạy song song.
