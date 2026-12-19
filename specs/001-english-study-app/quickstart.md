# Quickstart Validation Guide

## Prerequisites

Node.js LTS and a current browser. Network is only required for optional Cambridge/YouGlish/YouTube panels.

```bash
npm install
npm run dev
npm run test
npm run test:e2e
```

Validate: due count/theme; ten keyboard-rated cards that persist after reload; in-app panels close
with Escape and gracefully fail; contextual reading updates review state; cloze/sentence dictation
works with free/word-bank/first-letter and normalization switches; export, clear test DB, import,
and confirm restoration.
