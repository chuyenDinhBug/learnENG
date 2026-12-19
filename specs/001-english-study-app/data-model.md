# Data Model

| Entity | Essential fields | Rules |
|---|---|---|
| CatalogueManifest | sourceUrl, version, retrievedAt, checksum | One active manifest. |
| VocabularyItem | id, lemma, partOfSpeech, cefrLevel, glossVi, dictionaryUrl | Stable Oxford ID; senses remain distinct. |
| NativeLearningContent | wordId, senses, phoneticsUkUs, audioUrls, examples, illustrationRefs, provenance | Examples carry Vietnamese meaning and translation status. |
| CardState | wordId, state, dueAt, stability, difficulty, reps, lapses | One per word; index `dueAt`. |
| ReviewLog | id, wordId, rating, reviewedAt, scheduledDueAt | Append only. |
| ContextualPassage | bodyVi, linkedWordIds, source | Linked words must exist. |
| DictationExercise | sourceType, sourceId, transcript, segments, transcriptStatus | Ordered segments. |
| DictationAttempt | mode, hintStyle, ignoreCase, ignorePunctuation, answer, result | Modes: cloze/sentence; hints: free/word-bank/first-letter. |
| ExternalReference | wordId, provider, canonicalUrl, availability | Cambridge/YouGlish, no media binary. |
| VisualAssociation | wordId, provider, mediaUrl, altText, selectedAt | One selected remote image/GIF URL per word. |
| Settings | theme, language, playbackSpeed, accent | One local record. |

Cards transition `new → learning → review`; lapse returns to learning. Each rating atomically appends a
log and updates state. Scheduler configuration/version, timezone, initial-card policy, and session
snapshot are persisted. Attempts transition `draft → submitted → evaluated`.
