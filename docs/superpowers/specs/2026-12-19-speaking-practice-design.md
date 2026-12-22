# Speaking practice with an AI partner: design

Date: 2026-12-19. Status: draft, awaiting approval.

## Intent

The user wants to practise spoken English by talking to an AI that is both a conversation partner and a teacher, in a natural, relaxed way. Example session: topic "booking a hotel room". The AI plays the hotel clerk in English. The user can step out of the role at any time and ask in Vietnamese ("I want to ask the room price but don't know how to say it, suggest something"). The AI then explains in Vietnamese and gives English wording. When the user says something wrong, the AI points out the mistake and gives the corrected sentence.

## Goals

- Spoken conversation: the user talks by voice (push-to-talk); the AI answers by voice for English, with text on screen.
- Two roles in one chat: English role-play partner, and Vietnamese teacher answering questions and correcting mistakes.
- Mixed Vietnamese and English input from the user in the same session.
- Faithful capture of what the user said, including errors, so the AI can correct them.
- Free to run: no new paid service. Reuse the existing OpenRouter client (`src/features/ai/openAIClient.ts`).

## Non-goals (for now)

- Pronunciation scoring.
- Saving corrections as review cards or feeding the FSRS system. Decided by the user to be a later step.
- Persisting sessions across visits (not required by the first version).
- Vietnamese voice output. Teacher replies are text only. VieNeu TTS stays an optional later add-on.

## Anti-goals

- A chat that "fixes" the user's English silently in transcription, so mistakes are never shown.
- Heavy setup (Python servers, paid API keys) before the user can try it.

## Constraints

- Existing stack: React 19, Vite, TypeScript, existing AI settings panel and OpenRouter key.
- Speech models in the browser need a one-time download of a few hundred MB, and WebGPU (good in Chrome; slower fallback elsewhere).
- Benchmarks for Kokoro speed disagree between sources; real latency is unmeasured.

## Approaches considered

1. Browser built-in speech recognition and synthesis only. Cheapest, but Chrome only, one language per session, and recognition tends to correct the learner's mistakes. Rejected.
2. Local/browser models: Whisper (multilingual) in the browser for listening, existing OpenRouter LLM for replies, Kokoro-82M in the browser for English speech. Free, handles Vietnamese and English input. Costs: first-load download, per-turn latency. **Chosen** (the assistant's call after the user asked for free/light models).
3. Cloud realtime voice model. Most natural, expensive, weaker exact transcripts. Rejected.
4. VieNeu TTS: Vietnamese-focused, English quality unverified, runs as a local Python service. Not used for the first version.

## Design

- New practice screen "Luyện nói" next to the dictation feature, in `src/features/speaking/`.
- Pipeline per turn: hold button to record, Whisper transcribes (language auto-detected), transcript shown, LLM replies with a structured result, Kokoro reads the English part.
- LLM reply is a small JSON object so the UI can render the two roles differently: `{ role_play: string, teacher?: { vi_text: string, corrections?: [{ said, better, why }] } }`. The English role-play line is spoken; teacher text is shown only.
- System prompt sets the topic, the clerk persona, simple English suited to the user's level, and the rule to correct mistakes on the user's actual wording and to answer Vietnamese questions in Vietnamese.
- Topic is chosen at session start (free text plus a few suggestions).
- State: conversation held in memory for the session.
- Model download shows progress and is cached by the browser.

## Brain and conversation memory

- The brain is a `ChatFn`, selectable in settings: OpenRouter (default, fast) or ChatGPT web through the existing Playwright driver (`scripts/chatgpt-web-driver.mjs`, `/api/chatgpt-web`, dev server only, slow, starts a fresh ChatGPT chat per request). The driver is reused unchanged.
- Each request sends: system prompt (topic, persona, teacher rules, JSON format), a rolling **summary** of older turns, and the last few turns verbatim. The prompt therefore stays small however long the session runs, and no driver change is needed.
- Every N turns (builder tunes N, e.g. 6) the app asks the brain for a new summary (topic, what was practised, mistakes already corrected, user's level). It runs in the background while the user is talking, so it adds no visible delay.
- Cost of this choice: summaries lose exact wording of old turns. Accepted.
- Teacher language: English, simple words, slow speech by default. A button under each teacher message shows a Vietnamese version (text only). The user may still ask in Vietnamese.
- VieNeu TTS: optional later add-on, not in the first version.

## Left to the builder

- Exact Whisper model size and quantisation, Kokoro voice, and WebGPU/WASM fallback.
- The spike (below) decides whether per-turn latency is acceptable; if not, fall back to cloud speech recognition or the browser's recognition.
- UI layout details and visual style, following the existing app.

## Build order (user's priority: conversation first)

1. **Chat works first, text only.** Screen with topic choice, the user types (Vietnamese or English), the AI replies as the English partner and as the Vietnamese teacher with corrections. No voice yet. This proves the prompt and the two-role behaviour.
2. **Voice output.** Kokoro reads the English line.
3. **Voice input.** Push-to-talk with Whisper. A short spike measuring per-turn delay comes before this step.
