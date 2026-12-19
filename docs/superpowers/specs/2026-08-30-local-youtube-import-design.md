# Local YouTube Link Import

## Goal

Let the learner paste one YouTube URL and import a playable dictation lesson without manually supplying a transcript. This phase works only while the app is running through the local Vite development server.

## User flow

1. Open **Add your video** and paste a supported YouTube URL.
2. Select **Get video information**.
3. The app displays title, channel, thumbnail, duration, selected English caption track, and the number of generated practice sentences.
4. Confirm **Save to library**. The lesson remains learner-owned local data and can be deleted.
5. If automatic import is unavailable, keep the existing manual timed-transcript form as the fallback.

## Architecture

The Vite development plugin exposes `POST /api/youtube-import`. It validates and canonicalizes the URL, then invokes local `yt-dlp` with a fixed argument list through `execFile`; no user text is interpolated into a shell command. The process retrieves JSON metadata and English subtitle files only. It must never download video or audio.

The import service prefers manual English captions, then English automatic captions. It converts WebVTT into ordered sentence segments using the existing dictation segmentation pipeline, removes non-speech-only cues, validates timestamps, and returns a preview payload. The React client never receives local filesystem paths and persists a lesson only after explicit confirmation.

Practice chunks target 10 words, prefer 7–12 words, and never exceed 15 words. Natural short sentences stay intact. Long sentences split first at punctuation, clause, or pause boundaries nearest the target; a proportional timestamp boundary is the final fallback. The same normalization is applied to the existing curated A2/B1 library and every newly imported lesson.

## Boundaries and safety

- Accept only `youtube.com`, `youtube-nocookie.com`, and `youtu.be` video URLs with a valid 11-character video ID.
- One import process at a time, 45-second timeout, bounded output, temporary directory per request, and cleanup after success or failure.
- Reject unavailable/private/age-restricted videos, missing English captions, empty transcripts, overlapping timestamps, and videos over 60 minutes.
- Return stable Vietnamese error codes/messages; do not expose command output, cookies, environment variables, or filesystem paths.
- `yt-dlp` must already be installed locally. The UI shows an actionable installation error when it is absent.
- No deployed backend, account, cloud storage, Whisper transcription, video/audio download, batch import, or background queue in this phase.

## Testing

- Unit-test URL validation, caption-track preference, VTT conversion, metadata mapping, limits, and error mapping.
- Test the Vite endpoint with an injected fake process runner; tests must not call YouTube.
- Component-test preview, confirmation, persistence, loading state, fallback, and validation errors.
- Perform one manual local import against a public captioned video, then run the full test suite and production build.

## Verification — 2026-08-30

- Local prerequisite: `yt-dlp 2026.08.19`; `npm run check:youtube-import` passed.
- Automated integration coverage: 49/49 focused tests passed across the import service, Vite adapter, browser client, preview/confirm UI, and trainer. A separate persistence test verifies save, same-ID replacement, and deletion without removing another imported lesson.
- Catalog: 8 curated lessons, 1,401 practice chunks, maximum 15 words per chunk, and no chunk over the hard limit.
- Full gate: 110/110 tests passed across 28 files; the TypeScript/Vite production build passed.
- Real import and browser smoke test: `Hi8Z1aQT3Lw` imported as **A2 English Listening Practice - Coffee** by Listening Time, duration 270 seconds, using automatic English captions (`automatic`, `en`). The service generated 80 ordered practice chunks. The browser displayed the same metadata and three timestamped samples, saved a `Tự chọn · 80 câu` card, and opened the trainer at `segment 1`, `1 / 80`, with captions off by default.
- The imported card remains in local storage pending explicit deletion confirmation. The safe no-English-caption path remains covered by injected service/endpoint tests.
