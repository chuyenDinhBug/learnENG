# TED Dictation Design

## Goal

Deliver an in-app, sentence-by-sentence YouTube dictation flow with TED as the first curated source. BBC is the next source once its transcript-alignment import path is ready.

## Scope and priorities

1. Curated TED/TED-Ed lessons with verified transcript segments and a YouTube player.
2. User-imported YouTube lessons, which require a timestamped transcript supplied by the user when automatic import cannot produce one.
3. Sequential small segments: play/replay, answer, grade, then advance.
4. Answer modes: free typing, word frames, first-letter hints; scoring options ignore capitalization and punctuation.
5. No new browser page: retain the Study Zone visual language and render dictation within the app.

## Lesson data

Each lesson stores source metadata and ordered segments:

```ts
type DictationSegment = {
  id: string;
  startSeconds: number;
  endSeconds: number;
  text: string;
};
```

TED is ingested from the official interactive transcript, which supplies a transcript aligned to playback. Imported URLs accept WebVTT/SRT or timestamped pasted transcript. A lesson without valid ordered timestamps is visible but cannot start a dictation session.

## BBC follow-up

BBC transcripts are imported from official scripts. For transcripts lacking timecodes, a local `whisper.cpp` alignment utility creates candidate segment boundaries, matches the official script to the recognized text, and flags mismatches for review. This import utility is separate from the learner-facing web app.

## Interaction and scoring

The player seeks to and loops only the active segment. The user can replay freely. Submitted input is normalized according to session settings, compared to the target segment, and rendered with correct/incorrect tokens. A correct answer moves forward; the user may reveal the answer and advance deliberately. Progress is saved locally per lesson and segment.

## Failure handling

Malformed or overlapping timestamps are rejected during import. An unavailable YouTube player or a lesson with no usable transcript leaves the learner in the library with a clear message; no guessed transcript is created. Imported content stays local to the browser.

## Testing

Unit tests cover transcript parsing, segment validation, answer normalization, mode-specific prompts, scoring, and sequential progress. UI tests cover replay, submit, reveal, and navigation without opening a new page.
