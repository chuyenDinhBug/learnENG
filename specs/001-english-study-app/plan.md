# Implementation Plan: English Study App

**Branch**: `001-english-study-app` | **Date**: 2026-08-29 | **Spec**: [spec.md](spec.md)

## Summary

Build a local-first single-page app for one learner: a versioned Oxford 3000 catalogue, deterministic
FSRS review scheduling, and browser-local learner data. Dictionary detail has two in-app tabs:
native **Learning** is the default, while passive **Cambridge Source** is an iframe reference. YouGlish/
YouTube are lazy enrichments; no enrichment may open a new tab or interrupt a study session.

## Technical Context

**Language/Version**: TypeScript; current Node.js LTS for development.

**Primary Dependencies**: React, Vite, React Router, Dexie/IndexedDB, tested FSRS module, YouGlish
widget, YouTube embedded player, Vitest, React Testing Library, Playwright, axe-core.

**Storage**: IndexedDB for catalogue, structured native learning content, review state/log, settings,
source metadata and media URLs. A repeatable personal build-time pipeline creates native content from
configured ingestion and translation adapters; it never stores raw HTML or media binaries. Versioned
JSON export/import backs up learner-owned data. No account, server database, cross-device sync, or
video files in MVP.

**Testing**: Vitest (domain); React Testing Library (accessible UI); Playwright (end-to-end and
embedded-source failures).

**Target Platform**: Modern desktop/mobile browsers; installable PWA shell and offline core review.
Third-party dictionary/video panels remain online-only.

**Constraints**: one learner; no new tab/window; keyboard-operable; source panels stay in-app; no
background video download.

**Content Providers**: Oxford official list for catalogue; configured personal ingestion/translation
adapters for native learning fields; Unsplash images and Tenor GIFs through media adapters; Cambridge
as passive Source-tab iframe only; YouGlish as embedded usage-video source.

## Constitution Check

| Gate | Decision |
|---|---|
| Learner outcomes | Due queue, interval explanation and feedback precede enrichment. |
| Correctness | Oxford manifest/source metadata; pure tested scoring and scheduling. |
| Privacy | No account/telemetry; IndexedDB and user-initiated backup only. |
| Accessibility | Keyboard, focus, labels, Escape-to-close and recovery are test gates. |
| Simplicity | One SPA, one local store; external content is adapter-based. |

**Result**: Pass. Native Learning remains usable independently of the Cambridge Source iframe.
Cambridge rendering is a runtime risk; its `blocked`/`unavailable` state affects only the Source tab.
A future licensed provider can supply native translated examples if required.

## Project Structure

```text
src/{app,components,features/{catalogue,review,reading,dictation,enrichments},domain,repositories,styles,test}/
public/data/                 # versioned Oxford catalogue + manifest
scripts/                     # repeatable source ingestion/validation
tests/{unit,component,e2e}/
```

**Structure Decision**: one local-first SPA preserves privacy/offline study and keeps every panel in
the current route.
