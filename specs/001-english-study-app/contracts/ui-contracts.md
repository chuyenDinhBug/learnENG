# UI and Provider Contracts

## DictionaryPanel

Input `wordId`; states `loading | available | blocked | unavailable`. Same-route drawer/modal with
labelled close and Escape. Never calls external navigation. Provider returns only canonical URL,
attribution, availability, and optional inline surface.

## UsageClipPanel

Input `wordId`, `lemma`, `accent`; states `loading | ready | empty | error`. Lazy-mounts YouGlish,
keeps flashcard state, and stops/removes player on close. Never stores a video.

## NativeLearningProvider and MediaProvider

`NativeLearningProvider.get(wordId)` returns senses, UK/US phonetics/audio URLs, examples with
Vietnamese meanings/translation status, illustrations, and provenance. `MediaProvider` searches
images or GIFs with `loading | ready | empty | error`; manual URL entry is the fallback.

## DictationSession

Input exercise and active segment; output transcript readiness, segment range, playback rate, replay
count, attempt state, accessible feedback, and next/retry/skip actions. Cloze word banks contain only
segment blanks and are keyboard-operable.

## ReviewScheduler

Input current `CardState`, rating, timestamp; output updated `CardState` + immutable `ReviewLog`.
Deterministic with fixed clock/configuration.

## DictationEvaluator

Input expected text, answer, mode, hint style, case/punctuation switches; output per-blank or
sentence diff, score, feedback tokens. `word-bank` is the same mode as “khung từ”.
