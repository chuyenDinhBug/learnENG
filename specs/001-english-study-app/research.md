# Research

## Decisions

**Local data and scheduling** — IndexedDB via Dexie is the source of truth; a pure FSRS module
updates `CardState` and append-only `ReviewLog`. It supports indexed due queries and offline use.
LocalStorage and a hosted database are rejected for this single-user MVP.

**Oxford ingestion** — a repeatable build-time script validates the official list and outputs a
versioned static catalogue/manifest. Runtime crawling is rejected for unreliable startup/source drift.

**Dictionary dual mode** — `DictionaryPanel` has a default native **Learning** tab and a passive
**Cambridge Source** tab. A repeatable personal ingestion/translation pipeline produces structured
native records (phonetics, audio URLs, senses, examples, Vietnamese meanings, illustration references,
and provenance) for Learning. Only Source attempts an inline frame and stores canonical URL/status;
its cross-origin DOM is never read to build native content.

**Visual media and dictation seeds** — Unsplash and Tenor adapters supply image/GIF search with a
manual URL fallback. Versioned seed files provide a contextual passage plus reviewed YouTube and
standalone-audio exercises with transcript/segment fixtures.

**Usage clips** — lazily mount YouGlish in an in-app panel; query selected word in English and expose
accent, speed, previous/next, close, loading, empty and error states. Direct YouTube search is rejected
because it requires ranking/transcript work.

**UI** — adapt supplied Study Zone tokens: warm paper, amber primary, teal/clay accents, readable
serif study content, sans controls, rounded cards/pills, focused sessions.
