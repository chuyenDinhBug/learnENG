import { useEffect, useMemo, useRef, useState, type ChangeEvent, type PointerEvent } from "react";
import {
  type DictationLesson,
  type DictationMode,
  type DictationSettings,
} from "../../domain/dictation";
import {
  evaluateDictation,
  hintForDictation,
} from "../../domain/dictationEvaluator";
import {
  advanceDictationSegment,
  createDictationSession,
  defaultOrder,
  shuffleOrder,
} from "../../domain/dictationSession";
import {
  loadDictationProgress,
  saveDictationProgress,
} from "./dictationRepository";
import { youtubeSegmentUrl } from "./youtubeSegment";
import { SubtitleMask } from "./SubtitleMask";
import { posDisplay, toGloss, type WordGloss } from "./wordGloss";
import {
  clampVideoSize,
  loadMask,
  loadVideoSize,
  MAX_MASK_OPACITY,
  MAX_VIDEO_SIZE,
  MIN_MASK_OPACITY,
  MIN_VIDEO_SIZE,
  saveMask,
  saveVideoSize,
  type MaskState,
} from "./maskGeometry";
import { dictionaryAudioUrl } from "../../domain/dictionaryAudio";
import {
  dictationPositionalWordDiff,
  dictationWordDiff,
  groupComparisonCells,
  withAnchoredTokens,
} from "../../domain/dictationWordDiff";
import { matchesBinding, displayBinding } from "../../domain/keybindings";
import { loadKeyBindings } from "../../repositories/keybindingRepository";
import type { Word } from "../../repositories/db";
import { senseLines } from "../../domain/cambridgeEnrichment";
import {
  isDictationWordSaved,
  lookupDictationWord,
  saveDictationWord,
} from "./dictationVocabularyRepository";
import {
  buildTranslationPrompt,
  parseTranslationSubtitles,
  translationForSegment,
  type DictationTranslationTrack,
} from "../../domain/subtitleTranslation";
import { translateSegments } from "../ai/subtitleTranslation";
import { TranslationProgress } from "./TranslationProgress";
import { SegmentEditor } from "./SegmentEditor";
import {
  PLAYBACK_SPEEDS,
  loadPlaybackSpeed,
  savePlaybackSpeed,
  speedLabel,
} from "./playbackSpeed";
import { applyLessonEdits, diffSegment, loadLessonEdits, nudgeLinked, saveSegmentEdit } from "./lessonEdits";
import { loadCambridgeLookups, mergeCambridgeGloss, lookupCambridge, saveCambridgeLookup } from "./cambridgeLookup";
import { chatGptWebChat } from "../ai/chatgptWebClient";
import { isAiConfigured, loadAiConfig } from "../../domain/aiConfig";
import {
  loadDictationTranslation,
  saveDictationTranslation,
} from "./dictationTranslationRepository";

const defaultSettings: DictationSettings = {
  mode: "word-frame",
  ignoreCase: true,
  ignorePunctuation: true,
};
const formatTime = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
const SEGMENT_LEAD_IN_SECONDS = 0.15;
const SEGMENT_TAIL_SECONDS = 0.15;
const SEGMENT_START_CONFIRMATION_WINDOW_SECONDS = 0.8;
type PracticeMode = "sentence" | "word";

const glossLabel = (value: string, gloss: WordGloss) =>
  [value, gloss.pos.join(" / "), gloss.vi].filter(Boolean).join(", ");

const GLOSS_KEY = "vocab-study:dictation-gloss";
const ASIDE_KEY = "vocab-study:dictation-aside";
const LAYOUT_KEY = "vocab-study:dictation-layout";

function WordGlossBody({ value, gloss }: { value: string; gloss: WordGloss }) {
  return (
    <>
      {gloss.pos.length > 0 && <small className="gloss-pos">{gloss.pos.map(posDisplay).join(" / ")}</small>}
      <span className="gloss-word">{value}</span>
      {gloss.ipa && <small className="gloss-ipa">{gloss.ipa}</small>}
      {gloss.lemma && <small className="gloss-ipa">({gloss.lemma})</small>}
      {gloss.vi && <small className="gloss-vi">{gloss.vi}</small>}
    </>
  );
}

export function DictationTrainer({
  lesson: baseLesson,
  onExit,
  onStudyWord,
  onVocabularyChanged,
  keyBindings,
}: {
  lesson: DictationLesson;
  onExit: () => void;
  onStudyWord?: (word: Word) => void;
  onVocabularyChanged?: () => void;
  keyBindings?: Record<string, string>;
}) {
  const bindings = useMemo(
    () => keyBindings ?? loadKeyBindings(),
    [keyBindings],
  );
  // The learner's own fixes to subtitle text and timing, applied on top of the lesson. Progress stays keyed to the
  // original lesson so a fix never resets it.
  const [lessonEdits, setLessonEdits] = useState(() => loadLessonEdits(baseLesson.id));
  const lesson = useMemo(() => applyLessonEdits(baseLesson, lessonEdits), [baseLesson, lessonEdits]);
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [linkNeighbours, setLinkNeighbours] = useState(true);
  const [savedProgress] = useState(() => loadDictationProgress(baseLesson));
  const [session, setSession] = useState(() => {
    const saved = savedProgress;
    if (
      saved &&
      saved.segmentIndex >= 0 &&
      saved.segmentIndex < lesson.segments.length &&
      saved.completed < lesson.segments.length
    ) {
      return {
        segmentIndex: saved.segmentIndex,
        completed: saved.completed,
        totalSegments: lesson.segments.length,
      };
    }
    return createDictationSession(lesson.segments.length);
  });
  const [settings, setSettings] = useState<DictationSettings>(defaultSettings);
  const [order, setOrder] = useState<number[] | null>(() => savedProgress?.order ?? null);
  const [practiceMode, setPracticeMode] = useState<PracticeMode>("sentence");
  const [answer, setAnswer] = useState("");
  const [slotAnswer, setSlotAnswer] = useState<string[]>([]);
  const [hintAnswer, setHintAnswer] = useState<string[]>([]);
  const [activeSlot, setActiveSlot] = useState(0);
  const [activeFillSlot, setActiveFillSlot] = useState<number | null>(null);
  const [fillAnswer, setFillAnswer] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState<ReturnType<
    typeof evaluateDictation
  > | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(loadPlaybackSpeed);
  const playbackSpeedRef = useRef(playbackSpeed);
  const [selectedWord, setSelectedWord] = useState<{
    token: string;
    word?: Word;
    loading: boolean;
    saved: boolean;
    error?: string;
  } | null>(null);
  const [translationTrack, setTranslationTrack] = useState<DictationTranslationTrack | null>(
    () => loadDictationTranslation(lesson.id),
  );
  const [translationError, setTranslationError] = useState("");
  const [translationPromptCopied, setTranslationPromptCopied] = useState(false);
  const [translationPasteOpen, setTranslationPasteOpen] = useState(false);
  const [translationJson, setTranslationJson] = useState("");
  // The right-hand column (settings, translation, session stats) is only needed now and then, so the gear hides it.
  const [asideVisible, setAsideVisible] = useState(() => {
    try { return window.localStorage.getItem(ASIDE_KEY) !== "0"; } catch { return true; }
  });
  const toggleAside = () => {
    setAsideVisible((value) => {
      try { window.localStorage.setItem(ASIDE_KEY, value ? "0" : "1"); } catch { /* optional */ }
      return !value;
    });
    focusAttemptInput();
  };
  // With the side column hidden there is room to put the video beside the typing area instead of above it.
  const [sideBySide, setSideBySide] = useState(() => {
    try { return window.localStorage.getItem(LAYOUT_KEY) === "horizontal"; } catch { return false; }
  });
  const toggleLayout = () => {
    setSideBySide((value) => {
      try { window.localStorage.setItem(LAYOUT_KEY, value ? "vertical" : "horizontal"); } catch { /* optional */ }
      return !value;
    });
    focusAttemptInput();
  };
  const [settingsPanelOpen, setSettingsPanelOpen] = useState(true);
  const [translationPanelOpen, setTranslationPanelOpen] = useState(true);
  const playerCardRef = useRef<HTMLElement>(null);
  const [mask, setMask] = useState<MaskState>(() => loadMask());
  const [showGloss, setShowGloss] = useState(() => {
    try { return window.localStorage.getItem(GLOSS_KEY) !== "0"; } catch { return true; }
  });
  const [glosses, setGlosses] = useState<Record<string, WordGloss | null>>({});
  const toggleGloss = () => setShowGloss((value) => {
    try { window.localStorage.setItem(GLOSS_KEY, value ? "0" : "1"); } catch { /* optional */ }
    return !value;
  });
  const videoResizeRef = useRef<{ startX: number; startY: number; startPx: number; containerPx: number; diagonal: boolean } | null>(null);
  const [videoSize, setVideoSize] = useState(() => loadVideoSize());
  const beginVideoResize = (event: PointerEvent<HTMLDivElement>, diagonal: boolean) => {
    const video = event.currentTarget.closest(".dictation-player-card")?.querySelector<HTMLElement>(".video");
    if (!video) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const startPx = video.getBoundingClientRect().width;
    videoResizeRef.current = { startX: event.clientX, startY: event.clientY, startPx, containerPx: startPx / (videoSize / 100), diagonal };
  };
  const moveVideoResize = (event: PointerEvent<HTMLDivElement>) => {
    const drag = videoResizeRef.current;
    if (!drag || !drag.containerPx) return;
    // The player is centred 16:9: vertical drag dy adds dy * 16/9 of width, horizontal drag dx adds 2 * dx (both sides grow).
    const byY = ((event.clientY - drag.startY) * 16) / 9;
    const byX = (event.clientX - drag.startX) * 2;
    const delta = drag.diagonal ? (byX + byY) / 2 : byY;
    changeVideoSize(((drag.startPx + delta) / drag.containerPx) * 100);
  };
  const endVideoResize = () => { videoResizeRef.current = null; };
  const changeVideoSize = (value: number) => { const next = clampVideoSize(value); setVideoSize(next); saveVideoSize(next); };
  const updateMask = (next: Partial<MaskState>) => setMask((current) => ({ ...current, ...next }));
  // Persist after dragging settles instead of on every pointermove (and outside the pure state updater).
  useEffect(() => {
    const timer = window.setTimeout(() => saveMask(mask), 250);
    return () => window.clearTimeout(timer);
  }, [mask]);
  const playerRef = useRef<HTMLIFrameElement>(null);
  const freeAnswerRef = useRef<HTMLTextAreaElement>(null);
  const slotInputRef = useRef<HTMLInputElement>(null);
  const stopTimerRef = useRef<number | null>(null);
  const captionSyncTimersRef = useRef<number[]>([]);
  const segmentLocatedRef = useRef(false);
  const seekCorrectionRequestedRef = useRef(false);
  const finished = session.completed === session.totalSegments;
  const segmentIndex = order
    ? order[session.segmentIndex]
    : session.segmentIndex;
  const segment = lesson.segments[segmentIndex];
  const currentTranslation = useMemo(
    () => translationTrack ? translationForSegment(segment, translationTrack.cues) : "",
    [segment, translationTrack],
  );
  const playbackStartSeconds = Math.max(
    0,
    segment.startSeconds - SEGMENT_LEAD_IN_SECONDS,
  );
  const playbackEndSeconds = segment.endSeconds + SEGMENT_TAIL_SECONDS;
  const playbackStartRef = useRef(playbackStartSeconds);
  const playbackEndRef = useRef(playbackEndSeconds);
  playbackStartRef.current = playbackStartSeconds;
  playbackEndRef.current = playbackEndSeconds;
  const initialPlaybackStartSeconds = Math.max(
    0,
    (lesson.segments[order ? order[0] : 0]?.startSeconds ?? 0) -
      SEGMENT_LEAD_IN_SECONDS,
  );
  let wordIndex = 0;
  const slotTokens = (
    segment.text.match(/[A-Za-z]+(?:'[A-Za-z]+)?|[^\sA-Za-z]+/g) ?? []
  ).map((value) =>
    /^[A-Za-z]/.test(value)
      ? { type: "word" as const, value, wordIndex: wordIndex++ }
      : { type: "punctuation" as const, value },
  );
  const words = slotTokens
    .filter(
      (token): token is Extract<(typeof slotTokens)[number], { type: "word" }> =>
        token.type === "word",
    )
    .map((token) => token.value);
  const firstHintSlot = words.findIndex((word) => word.length > 1);
  const nextHintSlot = (index: number) =>
    words.findIndex((word, candidate) => candidate > index && word.length > 1);
  const previousHintSlot = (index: number) => {
    for (let candidate = index - 1; candidate >= 0; candidate -= 1)
      if (words[candidate].length > 1) return candidate;
    return -1;
  };
  const blankIndexes = words
    .map((word, index) => ({ word, index }))
    .filter(({ word }) => word.length > 3)
    .slice(0, Math.min(4, Math.max(1, words.length - 1)))
    .map(({ index }) => index);
  const firstBlankIndex = blankIndexes[0] ?? 0;
  const nextBlankIndex = (index: number) =>
    blankIndexes.find((candidate) => candidate > index) ?? -1;
  const previousBlankIndex = (index: number) => {
    for (let candidate = blankIndexes.length - 1; candidate >= 0; candidate -= 1)
      if (blankIndexes[candidate] < index) return blankIndexes[candidate];
    return -1;
  };
  const attempt =
    practiceMode === "word"
      ? words
          .map((word, index) =>
            blankIndexes.includes(index) ? (fillAnswer[index] ?? "") : word,
          )
          .join(" ")
      : settings.mode === "free"
        ? answer
        : settings.mode === "first-letter"
          ? words
              .map((word, index) => `${word[0]}${hintAnswer[index] ?? ""}`)
              .join(" ")
          : slotAnswer.join(" ");
  const typedWordCount =
    practiceMode === "word"
      ? Object.values(fillAnswer).filter((value) => value.trim()).length
      : settings.mode === "free"
        ? answer.trim()
          ? answer.trim().split(/\s+/).length
          : 0
        : settings.mode === "first-letter"
          ? hintAnswer.filter((value) => value?.trim()).length
          : slotAnswer.filter((value) => value?.trim()).length;
  const hasAttempt = typedWordCount > 0;
  const answerLocked = revealed || Boolean(checked?.correct);
  const positionalAttemptSlots: (string | undefined)[] | null =
    practiceMode === "word"
      ? words.map((word, index) =>
          blankIndexes.includes(index) ? fillAnswer[index] : word,
        )
      : settings.mode === "word-frame"
        ? words.map((_, index) => slotAnswer[index])
        : settings.mode === "first-letter"
          ? words.map((word, index) =>
              word.length === 1
                ? word
                : hintAnswer[index]?.trim()
                  ? `${word[0]}${hintAnswer[index]}`
                  : undefined,
            )
          : null;
  const source = useMemo(
    () =>
      youtubeSegmentUrl(
        lesson.youtubeId,
        initialPlaybackStartSeconds,
        0,
        0,
      ),
    [lesson.youtubeId],
  );

  useEffect(() => {
    saveDictationProgress(baseLesson, order ? { ...session, order } : session);
  }, [baseLesson, session, order]);

  const focusAttemptInput = () => {
    if (answerLocked) return;
    const input =
      practiceMode === "word" || settings.mode !== "free"
        ? slotInputRef.current
        : freeAnswerRef.current;
    input?.focus({ preventScroll: true });
  };

  useEffect(() => {
    focusAttemptInput();
  }, [
    activeFillSlot,
    activeSlot,
    practiceMode,
    segment.id,
    settings.ignoreCase,
    settings.ignorePunctuation,
    settings.mode,
    answerLocked,
    checked,
    revealed,
  ]);

  const playerCommand = (func: string, args: unknown[] = []) =>
    playerRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func, args }),
      "*",
    );
  const syncCaptions = (enabled: boolean) => {
    if (enabled) {
      playerCommand("loadModule", ["captions"]);
      playerCommand("setOption", ["captions", "track", { languageCode: "en" }]);
    } else {
      playerCommand("setOption", ["captions", "track", {}]);
      playerCommand("unloadModule", ["captions"]);
      playerCommand("unloadModule", ["cc"]);
    }
  };
  const clearStopTimer = () => {
    if (stopTimerRef.current === null) return;
    window.clearTimeout(stopTimerRef.current);
    stopTimerRef.current = null;
  };
  const clearPlaybackTimers = () => {
    clearStopTimer();
    captionSyncTimersRef.current.forEach((timer) => window.clearTimeout(timer));
    captionSyncTimersRef.current = [];
  };
  const stopSegment = () => {
    clearPlaybackTimers();
    playerCommand("pauseVideo");
    setPlaying(false);
  };
  const armStopTimer = (currentTime: number) => {
    clearStopTimer();
    // Slower playback takes proportionally longer to reach the end of the sentence.
    const remainingMs = Math.max(
      250,
      ((playbackEndRef.current - currentTime) * 1000) / playbackSpeedRef.current,
    );
    stopTimerRef.current = window.setTimeout(stopSegment, remainingMs + 900);
  };
  const playSegmentAt = (targetStart: number, targetEnd: number) => {
    clearPlaybackTimers();
    segmentLocatedRef.current = false;
    seekCorrectionRequestedRef.current = false;
    playbackStartRef.current = targetStart;
    playbackEndRef.current = targetEnd;
    playerRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "listening", id: "dictation-player" }),
      "*",
    );
    playerCommand("seekTo", [targetStart, true]);
    syncCaptions(captionsEnabled);
    playerCommand("setPlaybackRate", [playbackSpeedRef.current]);
    playerCommand("playVideo");
    playerCommand("getCurrentTime");
    // YouTube can drop the rate while the iframe is still starting, so apply it again shortly after.
    captionSyncTimersRef.current = [1100, 1700].map((delay) =>
      window.setTimeout(() => {
        syncCaptions(captionsEnabled);
        playerCommand("setPlaybackRate", [playbackSpeedRef.current]);
      }, delay),
    );
    setPlaying(true);
    focusAttemptInput();
  };
  const playSegment = () =>
    playSegmentAt(playbackStartRef.current, playbackEndRef.current);
  const replaySegment = () => {
    playerCardRef.current?.scrollIntoView?.({
      behavior: "smooth",
      block: "start",
    });
    playSegment();
  };
  const chooseSpeed = (speed: number) => {
    playbackSpeedRef.current = speed;
    setPlaybackSpeed(speed);
    savePlaybackSpeed(speed);
    playerCommand("setPlaybackRate", [speed]);
    focusAttemptInput();
  };
  const toggleCaptions = () => {
    const enabled = !captionsEnabled;
    setCaptionsEnabled(enabled);
    syncCaptions(enabled);
    focusAttemptInput();
  };

  useEffect(() => {
    const receiveTime = (event: MessageEvent) => {
      if (!event.origin.includes("youtube")) return;
      if (event.source !== playerRef.current?.contentWindow) return;
      try {
        const payload =
          typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        const currentTime = payload?.info?.currentTime;
        if (!playing || typeof currentTime !== "number") return;

        if (!segmentLocatedRef.current) {
          const outsideStartWindow =
            currentTime < playbackStartRef.current - 0.35 ||
            currentTime >
              playbackStartRef.current +
                SEGMENT_START_CONFIRMATION_WINDOW_SECONDS;
          if (outsideStartWindow) {
            if (seekCorrectionRequestedRef.current) return;
            // YouTube can ignore the first seek while its iframe is starting.
            // Correct it once only; repeated unconditional seeks replay the
            // first syllable and make the audio stutter.
            seekCorrectionRequestedRef.current = true;
            playerCommand("seekTo", [playbackStartRef.current, true]);
            playerCommand("playVideo");
            return;
          }

          segmentLocatedRef.current = true;
          // The iframe can spend several seconds buffering after receiving
          // seek/play. Start the fallback clock only after YouTube reports
          // its actual playback position so initial playback is not cut short.
          armStopTimer(currentTime);
          return;
        }

        if (currentTime >= playbackEndRef.current - 0.08) {
          stopSegment();
        }
      } catch {
        /* Ignore messages from the embedded player that are not JSON. */
      }
    };
    const pollTime = window.setInterval(() => {
      if (playing) playerCommand("getCurrentTime");
    }, 180);
    window.addEventListener("message", receiveTime);
    return () => {
      window.clearInterval(pollTime);
      window.removeEventListener("message", receiveTime);
    };
  }, [playing]);

  useEffect(() => () => clearPlaybackTimers(), [segment.id]);

  // Enter with nothing typed means "I could not catch it": show the answer rather than doing nothing.
  const submitAttempt = () => {
    if (hasAttempt) check();
    else setRevealed(true);
  };
  const check = () => {
    if (!positionalAttemptSlots) {
      setChecked(evaluateDictation(attempt, segment.text, settings));
      return;
    }

    const parts = dictationPositionalWordDiff(
      positionalAttemptSlots,
      segment.text,
    );
    setChecked({
      correct: parts.every((part) => part.kind === "correct"),
      missing: parts
        .filter((part) => part.kind === "missing" || part.kind === "correction")
        .map((part) => part.value),
      unexpected: parts
        .filter((part) => part.kind === "unexpected")
        .map((part) => part.value),
      normalizedExpected: words.join(" "),
    });
  };
  const resetAttempt = () => {
    setAnswer("");
    setSlotAnswer([]);
    setHintAnswer([]);
    setActiveSlot(
      settings.mode === "first-letter" ? Math.max(0, firstHintSlot) : 0,
    );
    setActiveFillSlot(firstBlankIndex);
    setFillAnswer({});
    setChecked(null);
    setRevealed(false);
  };
  const replayAndRetry = () => {
    resetAttempt();
    replaySegment();
  };
  // Back from the answer to the typing card with what was typed still in it.
  const retryTyping = () => {
    setChecked(null);
    setRevealed(false);
  };
  // Quick fixes to the current sentence's subtitle (see SegmentEditor). Stored beside the lesson, never in it.
  const editing = editingSegmentId === segment.id;
  const originalSegment = baseLesson.segments[segmentIndex];
  const commitSegmentEdit = (next: { text: string; startSeconds: number; endSeconds: number }) => {
    try {
      setLessonEdits(saveSegmentEdit(baseLesson.id, originalSegment.id, diffSegment(originalSegment, next)));
      setTranslationError("");
    } catch (reason) {
      setTranslationError(reason instanceof Error ? reason.message : "Không lưu được chỉnh sửa.");
    }
  };
  const previewRange = (start: number, end: number) =>
    playSegmentAt(Math.max(0, start - SEGMENT_LEAD_IN_SECONDS), end + SEGMENT_TAIL_SECONDS);
  // Saves new timing for any sentence of the lesson, keeping whatever text edit it already has.
  const commitTimingAt = (index: number, range: { startSeconds?: number; endSeconds?: number }) => {
    const original = baseLesson.segments[index];
    const current = lesson.segments[index];
    try {
      setLessonEdits(saveSegmentEdit(baseLesson.id, original.id, diffSegment(original, { ...current, ...range })));
    } catch (reason) {
      setTranslationError(reason instanceof Error ? reason.message : "Không lưu được chỉnh sửa.");
    }
  };
  const applyTimingMove = (moved: { current: { startSeconds: number; endSeconds: number }; previous?: { endSeconds: number }; next?: { startSeconds: number } }) => {
    commitTimingAt(segmentIndex, moved.current);
    if (moved.previous) commitTimingAt(segmentIndex - 1, { endSeconds: moved.previous.endSeconds });
    if (moved.next) commitTimingAt(segmentIndex + 1, { startSeconds: moved.next.startSeconds });
    previewRange(moved.current.startSeconds, moved.current.endSeconds);
  };
  const nudgeSegment = (edge: "start" | "end", delta: number) =>
    applyTimingMove(
      nudgeLinked(
        segment,
        edge,
        delta,
        { previous: lesson.segments[segmentIndex - 1], next: lesson.segments[segmentIndex + 1] },
        linkNeighbours,
      ),
    );
  // Fixing the text clears the typed attempt (its words no longer line up), but a learner who was looking at the answer
  // keeps looking at it: the answer card stays open and now shows the corrected sentence.
  const restartAttemptKeepingAnswer = () => {
    const keepAnswer = revealed || Boolean(checked);
    resetAttempt();
    if (keepAnswer) setRevealed(true);
  };
  const saveSegmentText = (text: string) => {
    commitSegmentEdit({ text, startSeconds: segment.startSeconds, endSeconds: segment.endSeconds });
    restartAttemptKeepingAnswer();
  };
  const resetSegmentEdit = () => {
    // Give back a boundary that was dragged along with this sentence, but only where it still touches it.
    const before = lesson.segments[segmentIndex - 1];
    const after = lesson.segments[segmentIndex + 1];
    if (linkNeighbours && before && Math.abs(before.endSeconds - segment.startSeconds) < 0.011)
      commitTimingAt(segmentIndex - 1, { endSeconds: baseLesson.segments[segmentIndex - 1].endSeconds });
    if (linkNeighbours && after && Math.abs(after.startSeconds - segment.endSeconds) < 0.011)
      commitTimingAt(segmentIndex + 1, { startSeconds: baseLesson.segments[segmentIndex + 1].startSeconds });
    setLessonEdits(saveSegmentEdit(baseLesson.id, originalSegment.id, {}));
    restartAttemptKeepingAnswer();
  };
  const segmentEditor = editing ? (
    <SegmentEditor
      key={segment.id}
      text={segment.text}
      startSeconds={segment.startSeconds}
      endSeconds={segment.endSeconds}
      edited={Boolean(lessonEdits[segment.id])}
      previous={lesson.segments[segmentIndex - 1]}
      next={lesson.segments[segmentIndex + 1]}
      linked={linkNeighbours}
      onLinkedChange={setLinkNeighbours}
      onSaveText={saveSegmentText}
      onNudge={nudgeSegment}
      onMove={applyTimingMove}
      onPreview={() => previewRange(segment.startSeconds, segment.endSeconds)}
      onReset={resetSegmentEdit}
      onClose={() => setEditingSegmentId(null)}
    />
  ) : null;
  const editToggle = (
    <button
      type="button"
      className="quiet-button"
      aria-pressed={editing}
      onClick={() => setEditingSegmentId(editing ? null : segment.id)}
    >
      ✎ {lessonEdits[segment.id] ? "Đã chỉnh · " : ""}Chỉnh câu
    </button>
  );
  // Annotate the revealed answer from the local library (offline). Cheap: one indexed lookup per distinct word.
  const answerRevealed = revealed || Boolean(checked?.correct);
  const [lookupVersion, setLookupVersion] = useState(0);
  const [lookupProgress, setLookupProgress] = useState<[number, number] | null>(null);
  const [lookupError, setLookupError] = useState("");
  const lookupRef = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => lookupRef.current?.abort(), []);
  // Words with no chip that Cambridge has not been asked about yet (it only knows plain words, not contractions).
  const unlookedWords = Object.entries(glosses)
    .filter(([word, gloss]) => (gloss === null || !gloss.vi) && /^[a-z]+$/.test(word) && !(word in loadCambridgeLookups()))
    .map(([word]) => word);
  const lookUpMissingWords = async (words: string[]) => {
    lookupRef.current?.abort();
    const controller = new AbortController();
    lookupRef.current = controller;
    setLookupError("");
    setLookupProgress([0, words.length]);
    try {
      for (const [index, word] of words.entries()) {
        saveCambridgeLookup(await lookupCambridge(word, controller.signal));
        setLookupProgress([index + 1, words.length]);
        setLookupVersion((value) => value + 1);
      }
    } catch (reason) {
      if (!controller.signal.aborted) setLookupError(reason instanceof Error ? reason.message : "Không tra được từ trên Cambridge.");
    } finally {
      if (lookupRef.current === controller) setLookupProgress(null);
    }
  };
  useEffect(() => {
    if (!showGloss || !answerRevealed) return;
    let cancelled = false;
    setGlosses({});
    const tokens = [...new Set((segment.text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) ?? []).map((value) => value.toLowerCase()))];
    const looked = loadCambridgeLookups();
    void Promise.all(tokens.map(async (token) => [token, mergeCambridgeGloss(toGloss(await lookupDictationWord(token), token, "us", lesson.glosses?.[segment.id]?.[token]), looked[token]) ?? null] as const))
      .then((entries) => { if (!cancelled) setGlosses(Object.fromEntries(entries)); })
      .catch(() => { if (!cancelled) setGlosses({}); });
    return () => { cancelled = true; };
  }, [showGloss, answerRevealed, segment.text, segment.id, lesson.glosses, lookupVersion]);

  // One-word Cambridge lookup from the word popup, for any word the library does not explain.
  const [popupLookup, setPopupLookup] = useState<{ token: string; loading: boolean; error: string } | null>(null);
  const lookUpPopupWord = async (token: string) => {
    const key = token.toLowerCase();
    lookupRef.current?.abort();
    const controller = new AbortController();
    lookupRef.current = controller;
    setPopupLookup({ token: key, loading: true, error: "" });
    try {
      saveCambridgeLookup(await lookupCambridge(key, controller.signal));
      setLookupVersion((value) => value + 1);
      setPopupLookup(null);
    } catch (reason) {
      if (!controller.signal.aborted) setPopupLookup({ token: key, loading: false, error: reason instanceof Error ? reason.message : "Không tra được từ trên Cambridge." });
    }
  };
  const openWordLookup = async (token: string) => {
    setPopupLookup(null);
    setSelectedWord({ token, loading: true, saved: false });
    try {
      const word = await lookupDictationWord(token);
      const saved = word ? await isDictationWordSaved(word.id) : false;
      setSelectedWord({ token, word, loading: false, saved });
    } catch {
      setSelectedWord({
        token,
        loading: false,
        saved: false,
        error: "Không thể mở dữ liệu từ lúc này.",
      });
    }
  };
  const saveSelectedWord = async () => {
    if (!selectedWord) return undefined;
    const saved = await saveDictationWord(selectedWord.token, {
      lessonId: lesson.id,
      segmentId: segment.id,
      sentence: segment.text,
    });
    setSelectedWord((current) =>
      current
        ? { ...current, word: saved.word, loading: false, saved: true }
        : current,
    );
    onVocabularyChanged?.();
    return saved.word;
  };
  const studySelectedWord = async () => {
    const word = await saveSelectedWord();
    if (word) onStudyWord?.(word);
  };
  const speakSelectedWord = () => {
    if (!selectedWord) return;
    const lemma = selectedWord.word?.lemma ?? selectedWord.token;
    const fallback = () => {
      if (!("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(lemma);
      utterance.lang = "en-US";
      window.speechSynthesis.speak(utterance);
    };
    const audioUrl =
      selectedWord.word?.usAudio ?? dictionaryAudioUrl(lemma, "en-US");
    if (!audioUrl) return fallback();
    const audio = new Audio(audioUrl);
    audio.addEventListener("error", fallback, { once: true });
    void audio.play().catch(fallback);
  };
  const applyTranslationJson = (content: string, sourceName: string) => {
    setTranslationError("");
    try {
      const cues = parseTranslationSubtitles(content, sourceName);
      if (!cues.length) {
        setTranslationError("Không tìm thấy câu dịch có timestamp hợp lệ.");
        return false;
      }
      const segmentIds = new Set(lesson.segments.map((item) => item.id));
      if (
        cues.length !== lesson.segments.length ||
        cues.some((cue) => !cue.segmentId || !segmentIds.has(cue.segmentId))
      ) {
        setTranslationError(
          `JSON phải có đủ ${lesson.segments.length} segmentId đúng như prompt.`,
        );
        return false;
      }
      const track: DictationTranslationTrack = {
        lessonId: lesson.id,
        language: "vi",
        sourceName,
        importedAt: Date.now(),
        cues,
      };
      saveDictationTranslation(track);
      setTranslationTrack(track);
      return true;
    } catch {
      setTranslationError("JSON không hợp lệ hoặc không đúng format trong prompt.");
      return false;
    }
  };
  const importTranslation = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      applyTranslationJson(await file.text(), file.name);
    } catch {
      setTranslationError("Không thể đọc file bản dịch này.");
    } finally {
      event.target.value = "";
    }
  };
  const importPastedTranslation = () => {
    if (!applyTranslationJson(translationJson, "Bản dịch đã dán.json")) return;
    setTranslationJson("");
    setTranslationPasteOpen(false);
  };
  const [autoTranslating, setAutoTranslating] = useState<[number, number] | null>(null);
  const autoTranslateRef = useRef<AbortController | undefined>(undefined);
  useEffect(() => () => autoTranslateRef.current?.abort(), []);
  const autoTranslate = async (viaChatGpt: boolean) => {
    const config = loadAiConfig();
    if (!viaChatGpt && !isAiConfigured(config)) {
      setTranslationError("Chưa cấu hình AI. Vào Cài đặt → Trợ lí AI, hoặc dùng nút ChatGPT web.");
      return;
    }
    autoTranslateRef.current?.abort();
    const controller = new AbortController();
    autoTranslateRef.current = controller;
    setTranslationError("");
    setAutoTranslating([0, 0]);
    try {
      const cues = await translateSegments(config, lesson.segments, {
        title: lesson.title,
        signal: controller.signal,
        onProgress: (done, total) => setAutoTranslating([done, total]),
        ...(viaChatGpt ? { chat: chatGptWebChat, batchSize: 40, timeoutMs: 900_000 } : {}),
      });
      if (controller.signal.aborted) return;
      if (!cues.length) {
        setTranslationError("AI không trả về câu dịch nào. Thử lại.");
        return;
      }
      const track: DictationTranslationTrack = {
        lessonId: lesson.id,
        language: "vi",
        sourceName: viaChatGpt ? "Dịch bằng ChatGPT web" : "Dịch bằng AI",
        importedAt: Date.now(),
        cues,
      };
      saveDictationTranslation(track);
      setTranslationTrack(track);
    } catch (reason) {
      if (!controller.signal.aborted) setTranslationError(reason instanceof Error ? reason.message : "Không thể dịch bằng AI.");
    } finally {
      if (autoTranslateRef.current === controller) setAutoTranslating(null);
    }
  };
  const copyTranslationPrompt = async () => {
    try {
      await navigator.clipboard.writeText(buildTranslationPrompt(lesson));
      setTranslationPromptCopied(true);
      window.setTimeout(() => setTranslationPromptCopied(false), 1800);
    } catch {
      setTranslationError("Không thể sao chép prompt. Hãy cấp quyền clipboard cho trình duyệt.");
    }
  };
  const continueLesson = (forceReveal = false) => {
    stopSegment();
    const next = advanceDictationSegment(
      session,
      Boolean(checked?.correct),
      forceReveal || revealed,
    );
    if (
      next.segmentIndex === session.segmentIndex &&
      next.completed === session.completed
    )
      return;
    const nextSegmentOrderIndex = order
      ? order[next.segmentIndex]
      : next.segmentIndex;
    const nextSegment = lesson.segments[nextSegmentOrderIndex];
    setSession(next);
    resetAttempt();
    const movedSegment = next.segmentIndex !== session.segmentIndex;
    if (movedSegment && nextSegment) {
      playSegmentAt(
        Math.max(0, nextSegment.startSeconds - SEGMENT_LEAD_IN_SECONDS),
        nextSegment.endSeconds + SEGMENT_TAIL_SECONDS,
      );
    }
  };
  const restartLesson = () => {
    stopSegment();
    setSession(createDictationSession(lesson.segments.length));
    resetAttempt();
    const first = lesson.segments[order ? order[0] : 0];
    if (first) {
      playSegmentAt(
        Math.max(0, first.startSeconds - SEGMENT_LEAD_IN_SECONDS),
        first.endSeconds + SEGMENT_TAIL_SECONDS,
      );
    }
  };

  const setLessonOrder = (random: boolean) => {
    stopSegment();
    if (random === Boolean(order)) return;
    resetAttempt();
    if (random) {
      setOrder((current) =>
        shuffleOrder(
          current ?? defaultOrder(lesson.segments.length),
          session.segmentIndex,
        ),
      );
    } else {
      // Stay on the sentence being practised instead of jumping to the same position in natural order.
      if (order) {
        const current = order[session.segmentIndex];
        setSession((value) => ({ ...value, segmentIndex: current }));
      }
      setOrder(null);
    }
  };

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (!matchesBinding(bindings["dictation.closeOverlay"], event)) return;
      setSelectedWord((current) => {
        if (current) {
          event.preventDefault();
          event.stopPropagation();
        }
        return null;
      });
    };
    document.addEventListener("keydown", closeOnEscape, true);
    return () => document.removeEventListener("keydown", closeOnEscape, true);
  }, [bindings]);

  const continueLessonRef = useRef(continueLesson);
  useEffect(() => {
    continueLessonRef.current = continueLesson;
  }, [continueLesson]);

  useEffect(() => {
    const advanceOnEnter = (event: KeyboardEvent) => {
      if (!matchesBinding(bindings["dictation.proceed"], event)) return;
      if (!checked && !revealed) return;
      if (selectedWord || editing) return;
      event.preventDefault();
      event.stopPropagation();
      // A wrong answer shows the answer first; only the next Enter moves on, so it is never skipped unseen.
      if (checked && !checked.correct && !revealed) {
        setRevealed(true);
        return;
      }
      continueLessonRef.current(!checked?.correct);
    };
    document.addEventListener("keydown", advanceOnEnter, true);
    return () => document.removeEventListener("keydown", advanceOnEnter, true);
  }, [checked, revealed, selectedWord, editing, bindings]);

  const replaySegmentRef = useRef(replaySegment);
  useEffect(() => {
    replaySegmentRef.current = replaySegment;
  }, [replaySegment]);

  useEffect(() => {
    const replayOnShortcut = (event: KeyboardEvent) => {
      if (!matchesBinding(bindings["dictation.replaySegment"], event)) return;
      if (finished || editing) return;
      event.preventDefault();
      event.stopPropagation();
      replaySegmentRef.current();
    };
    document.addEventListener("keydown", replayOnShortcut, true);
    return () => document.removeEventListener("keydown", replayOnShortcut, true);
  }, [bindings, finished, editing]);
  const hint =
    settings.mode === "free"
      ? null
      : hintForDictation(segment.text, settings.mode);

  if (finished)
    return (
      <main className="study-app">
        <section className="session">
          <div className="session-summary">
            <span className="eyebrow">HOÀN THÀNH</span>
            <h1>Đã xong bài nghe</h1>
            <p>
              Bạn đã luyện xong {lesson.segments.length} đoạn ngắn của “
              {lesson.title}”.
            </p>
            <div className="session-summary-actions">
              <button className="solid-button" onClick={restartLesson}>
                Học lại từ đầu
              </button>
              <button className="quiet-button" onClick={onExit}>
                Về thư viện
              </button>
            </div>
          </div>
        </section>
      </main>
    );
  return (
    <main className="study-app">
      <section className="session">
        <div className="session-bar dictation-session-bar">
          <button
            className="icon-button"
            onClick={onExit}
            aria-label="Kết thúc"
          >
            ×
          </button>
          <div className="dictation-progress-rail">
            <i>
              <b
                style={{
                  width: `${(session.completed / lesson.segments.length) * 100}%`,
                }}
              />
            </i>
          </div>
          <span className="dictation-counter">
            {session.segmentIndex + 1} / {lesson.segments.length}
          </span>
          <span className="pill dictation-source-pill">
            {lesson.title} · câu {session.segmentIndex + 1}
          </span>
          <div className="seg dictation-order">
            <button
              className={order ? "" : "active"}
              onClick={() => setLessonOrder(false)}
            >
              Tuần tự
            </button>
            <button
              className={order ? "active" : ""}
              onClick={() => setLessonOrder(true)}
            >
              Ngẫu nhiên
            </button>
          </div>
          {!asideVisible && (
            <button
              className={`icon-button${sideBySide ? " active" : ""}`}
              type="button"
              aria-label={sideBySide ? "Xếp dọc: video phía trên" : "Xếp ngang: video bên trái"}
              aria-pressed={sideBySide}
              title={sideBySide ? "Chuyển sang xếp dọc" : "Chuyển sang xếp ngang (video bên trái)"}
              onClick={toggleLayout}
            >
              ◫
            </button>
          )}
          <button
            className={`icon-button${asideVisible ? " active" : ""}`}
            type="button"
            aria-label={asideVisible ? "Ẩn cài đặt và bản dịch" : "Hiện cài đặt và bản dịch"}
            aria-pressed={asideVisible}
            title={asideVisible ? "Ẩn cột cài đặt, bản dịch" : "Hiện cột cài đặt, bản dịch"}
            onClick={toggleAside}
          >
            ⚙
          </button>
        </div>
        <div className="session-body dictation-session-body">
          <div className={`dictation-workspace dictation-workspace--wide${asideVisible ? "" : " is-aside-hidden"}${!asideVisible && sideBySide ? " is-horizontal" : ""}`}>
            <div className="dictation-layout">
              <article
                ref={playerCardRef}
                className="card dictation-player-card"
              >
                <div className="video" style={{ width: `${videoSize}%` }}>
                  <iframe
                    ref={playerRef}
                    key={source}
                    src={source}
                    title={`Đoạn ${session.segmentIndex + 1} của ${lesson.title}`}
                    allow="autoplay; encrypted-media"
                    onLoad={() => window.setTimeout(playSegment, 180)}
                  />
                  {mask.enabled && (
                    <SubtitleMask rect={mask} opacity={mask.opacity} onChange={(rect) => updateMask(rect)} />
                  )}
                  <span>
                    {formatTime(playbackStartSeconds)} –{" "}
                    {formatTime(playbackEndSeconds)}
                  </span>
                </div>
                <div
                  className="video-resize"
                  role="slider"
                  tabIndex={0}
                  aria-label="Kéo để đổi cỡ video"
                  aria-valuemin={MIN_VIDEO_SIZE}
                  aria-valuemax={MAX_VIDEO_SIZE}
                  aria-valuenow={videoSize}
                  title="Kéo lên/xuống để đổi cỡ video"
                  style={{ width: `${videoSize}%` }}
                  onPointerDown={(event) => beginVideoResize(event, false)}
                  onPointerMove={moveVideoResize}
                  onPointerUp={endVideoResize}
                  onPointerCancel={endVideoResize}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
                    event.preventDefault();
                    changeVideoSize(videoSize + (event.key === "ArrowDown" ? 5 : -5));
                  }}
                >
                  <div
                    className="video-resize-corner"
                    aria-hidden="true"
                    title="Kéo để đổi cỡ video"
                    onPointerDown={(event) => beginVideoResize(event, true)}
                    onPointerMove={moveVideoResize}
                    onPointerUp={endVideoResize}
                    onPointerCancel={endVideoResize}
                  />
                </div>
                <div className="segment-timeline">
                  <i />
                  <b
                    style={{
                      left: `${Math.min(94, (playbackStartSeconds / Math.max(playbackEndSeconds, 1)) * 100)}%`,
                    }}
                  />
                </div>
                <div className="player-actions">
                  <button className="outline-button" onClick={playSegment}>
                    {playing ? "↻ Nghe lại câu này" : "▶ Nghe câu này"}
                  </button>
                  <div className="speed-control" role="group" aria-label="Tốc độ phát">
                    {PLAYBACK_SPEEDS.map((speed) => (
                      <button
                        key={speed}
                        type="button"
                        className={playbackSpeed === speed ? "active" : ""}
                        aria-pressed={playbackSpeed === speed}
                        onClick={() => chooseSpeed(speed)}
                      >
                        {speedLabel(speed)}
                      </button>
                    ))}
                  </div>
                  <button
                    className={`caption-toggle mask-toggle${mask.enabled ? " active" : ""}`}
                    type="button"
                    aria-pressed={mask.enabled}
                    onClick={() => updateMask({ enabled: !mask.enabled })}
                  >
                    <span aria-hidden="true">▭</span>
                    Che phụ đề
                  </button>
                  {mask.enabled && (
                    <label className="mask-opacity">
                      Độ mờ
                      <input
                        type="range"
                        min={MIN_MASK_OPACITY}
                        max={MAX_MASK_OPACITY}
                        step={0.01}
                        value={mask.opacity}
                        aria-label="Độ mờ lớp phủ"
                        onChange={(event) => updateMask({ opacity: Number(event.target.value) })}
                      />
                    </label>
                  )}
                  <button
                    className={`caption-toggle${captionsEnabled ? " active" : ""}`}
                    type="button"
                    aria-label={captionsEnabled ? "Tắt phụ đề" : "Bật phụ đề"}
                    aria-pressed={captionsEnabled}
                    onClick={toggleCaptions}
                  >
                    <span aria-hidden="true">CC</span>
                    Phụ đề
                  </button>
                </div>
              </article>
              {/* The typing card and the answer card take turns in the same place, so nothing needs scrolling. */}
              {!(checked || revealed) && (
              <article className="card dictation-attempt-card">
                <div className="practice-head">
                  <span className="label">
                    {practiceMode === "sentence"
                      ? "Gõ lại câu bạn nghe"
                      : "Điền các từ còn thiếu"}
                  </span>
                </div>
                {practiceMode === "sentence" ? (
                  <>
                    {settings.mode === "free" ? (
                      <label className="dictation-input">
                        <span className="sr-only">Câu bạn nghe được</span>
                        <textarea
                          ref={freeAnswerRef}
                          aria-label="Câu bạn nghe được"
                          disabled={answerLocked}
                          value={answer}
                          onChange={(event) => {
                            setAnswer(event.target.value);
                            setChecked(null);
                          }}
                          onKeyDown={(event) => {
                            if (
                              matchesBinding(bindings["dictation.proceed"], event)
                            ) {
                              event.preventDefault();
                              submitAttempt();
                            }
                          }}
                          placeholder="Gõ lại câu tiếng Anh bạn nghe được…"
                          autoFocus
                        />
                      </label>
                    ) : settings.mode === "word-frame" ? (
                      <div
                        className="wslots"
                        role="group"
                        aria-label="Khung từ"
                      >
                        {slotTokens.map((token, tokenIndex) => {
                          if (token.type === "punctuation")
                            return (
                              <span className="pmark" key={`p-${tokenIndex}`}>
                                {token.value}
                              </span>
                            );

                          const index = token.wordIndex;
                          const value = slotAnswer[index] ?? "";
                          const slotStyle = {
                            "--n": token.value.length,
                          } as React.CSSProperties;

                          if (index === activeSlot)
                            return (
                              <label
                                className={answerLocked ? "ws ws-active is-locked" : "ws ws-active is-cur"}
                                key={`w-${index}`}
                                style={
                                  {
                                    ...slotStyle,
                                    "--typed": Math.min(
                                      value.length,
                                      token.value.length,
                                    ),
                                  } as React.CSSProperties
                                }
                              >
                                <span
                                  className="slot-character-track"
                                  aria-hidden="true"
                                >
                                  {Array.from(
                                    { length: token.value.length },
                                    (_, characterIndex) => (
                                      <span
                                        className={
                                          characterIndex < value.length
                                            ? "slot-character is-typed"
                                            : "slot-character"
                                        }
                                        key={characterIndex}
                                      >
                                        <span className="slot-letter">
                                          {value[characterIndex] ?? "\u00a0"}
                                        </span>
                                        <span className="slot-underline">_</span>
                                      </span>
                                    ),
                                  )}
                                  {!answerLocked && (
                                    <span
                                      className="slot-caret"
                                      style={{
                                        left: `${(Math.min(value.length, token.value.length) / token.value.length) * 100}%`,
                                      }}
                                    />
                                  )}
                                </span>
                                <input
                                  ref={slotInputRef}
                                  className={answerLocked ? "slot-capture" : "slot-capture is-cur"}
                                  aria-label={`Từ ${index + 1}`}
                                  disabled={answerLocked}
                                  value={value}
                                  maxLength={token.value.length}
                                  autoComplete="off"
                                  autoCapitalize="off"
                                  spellCheck={false}
                                  onChange={(event) => {
                                    const nextValue = event.target.value.slice(
                                      0,
                                      token.value.length,
                                    );
                                    const next = [...slotAnswer];
                                    next[index] = nextValue;
                                    setSlotAnswer(next);
                                    setChecked(null);
                                    if (
                                      nextValue.length === token.value.length &&
                                      index < words.length - 1
                                    )
                                      setActiveSlot(index + 1);
                                  }}
                                  onKeyDown={(event) => {
                                    if (
                                      matchesBinding(bindings["dictation.proceed"], event)
                                    ) {
                                      event.preventDefault();
                                      submitAttempt();
                                    } else if (
                                      matchesBinding(bindings["dictation.nextSlot"], event) &&
                                      !(event.key === " " && value.trim())
                                    ) {
                                      event.preventDefault();
                                      setActiveSlot((current) =>
                                        Math.min(current + 1, words.length - 1),
                                      );
                                    } else if (
                                      matchesBinding(bindings["dictation.previousSlot"], event)
                                    ) {
                                      event.preventDefault();
                                      setActiveSlot((current) =>
                                        Math.max(current - 1, 0),
                                      );
                                    } else if (
                                      event.key === " " && value.trim()
                                    ) {
                                      event.preventDefault();
                                      setActiveSlot((current) =>
                                        Math.min(
                                          current + 1,
                                          words.length - 1,
                                        ),
                                      );
                                    }
                                    if (event.key === "Backspace") {
                                      event.preventDefault();
                                      const next = [...slotAnswer];
                                      if (value) {
                                        next[index] = value.slice(0, -1);
                                      } else if (index > 0) {
                                        next[index - 1] = (
                                          next[index - 1] ?? ""
                                        ).slice(0, -1);
                                        setActiveSlot(index - 1);
                                      }
                                      setSlotAnswer(next);
                                      setChecked(null);
                                    }
                                  }}
                                />
                              </label>
                            );

                          if (value)
                            return (
                              <button
                                type="button"
                                className="ws is-done"
                                disabled={answerLocked}
                                key={`w-${index}`}
                                aria-label={`Sửa từ ${index + 1}`}
                                style={slotStyle}
                                onClick={() => setActiveSlot(index)}
                              >
                                <span
                                  className="slot-character-track"
                                  aria-hidden="true"
                                >
                                  {Array.from(
                                    { length: token.value.length },
                                    (_, characterIndex) => (
                                      <span
                                        className="slot-character is-typed"
                                        key={characterIndex}
                                      >
                                        <span className="slot-letter">
                                          {value[characterIndex] ?? "\u00a0"}
                                        </span>
                                        <span className="slot-underline">_</span>
                                      </span>
                                    ),
                                  )}
                                </span>
                              </button>
                            );

                          return (
                            <button
                              type="button"
                              className="ws"
                              disabled={answerLocked}
                              key={`w-${index}`}
                              aria-label={`Chuyển đến từ ${index + 1}`}
                              style={slotStyle}
                              onClick={() => setActiveSlot(index)}
                            >
                              <span
                                className="slot-character-track"
                                aria-hidden="true"
                              >
                                {Array.from(
                                  { length: token.value.length },
                                  (_, characterIndex) => (
                                    <span
                                      className="slot-character"
                                      key={characterIndex}
                                    >
                                      <span className="slot-letter">
                                        {"\u00a0"}
                                      </span>
                                      <span className="slot-underline">_</span>
                                    </span>
                                  ),
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div
                        className="wslots hint-slots"
                        role="group"
                        aria-label="Gợi ý chữ đầu"
                      >
                        {slotTokens.map((token, tokenIndex) => {
                          if (token.type === "punctuation")
                            return (
                              <span
                                className="pmark"
                                key={`hint-p-${tokenIndex}`}
                              >
                                {token.value}
                              </span>
                            );

                          const index = token.wordIndex;
                          const value = hintAnswer[index] ?? "";
                          const tailLength = Math.max(
                            0,
                            token.value.length - 1,
                          );
                          const slotStyle = {
                            "--n": token.value.length,
                          } as React.CSSProperties;
                          const tail = (
                            <>
                              <span className="hint-fixed-letter">
                                {token.value[0]}
                              </span>
                              {tailLength > 0 ? (
                                <span
                                  className="slot-character-track hint-tail-track"
                                  aria-hidden="true"
                                  style={
                                    {
                                      "--n": tailLength,
                                    } as React.CSSProperties
                                  }
                                >
                                  {Array.from(
                                    { length: tailLength },
                                    (_, characterIndex) => (
                                      <span
                                        className={
                                          characterIndex < value.length
                                            ? "slot-character is-typed"
                                            : "slot-character"
                                        }
                                        key={characterIndex}
                                      >
                                        <span className="slot-letter">
                                          {value[characterIndex] ?? "\u00a0"}
                                        </span>
                                        <span className="slot-underline">_</span>
                                      </span>
                                    ),
                                  )}
                                  {index === activeSlot && !answerLocked ? (
                                    <span
                                      className="slot-caret"
                                      style={{
                                        left: `${(Math.min(value.length, tailLength) / tailLength) * 100}%`,
                                      }}
                                    />
                                  ) : null}
                                </span>
                              ) : null}
                            </>
                          );

                          if (tailLength === 0)
                            return (
                              <span
                                className="ws hint-word hint-fixed-word"
                                key={`hint-w-${index}`}
                                style={slotStyle}
                              >
                                {tail}
                              </span>
                            );

                          if (index === activeSlot)
                            return (
                              <label
                                className={answerLocked ? "ws hint-word hint-active-word is-locked" : "ws hint-word hint-active-word is-cur"}
                                key={`hint-w-${index}`}
                                style={slotStyle}
                              >
                                {tail}
                                <input
                                  ref={slotInputRef}
                                  className="hint-capture"
                                  aria-label={`Phần còn lại của từ ${index + 1}`}
                                  disabled={answerLocked}
                                  value={value}
                                  maxLength={tailLength}
                                  autoComplete="off"
                                  autoCapitalize="off"
                                  spellCheck={false}
                                  onChange={(event) => {
                                    const nextValue = event.target.value.slice(
                                      0,
                                      tailLength,
                                    );
                                    const next = [...hintAnswer];
                                    next[index] = nextValue;
                                    setHintAnswer(next);
                                    setChecked(null);
                                    if (nextValue.length === tailLength) {
                                      const nextSlot = nextHintSlot(index);
                                      if (nextSlot >= 0) setActiveSlot(nextSlot);
                                    }
                                  }}
                                  onKeyDown={(event) => {
                                    if (
                                      matchesBinding(bindings["dictation.proceed"], event)
                                    ) {
                                      event.preventDefault();
                                      submitAttempt();
                                    } else if (
                                      matchesBinding(bindings["dictation.nextSlot"], event)
                                    ) {
                                      event.preventDefault();
                                      const nextSlot = nextHintSlot(index);
                                      if (nextSlot >= 0) setActiveSlot(nextSlot);
                                    } else if (
                                      matchesBinding(bindings["dictation.previousSlot"], event)
                                    ) {
                                      event.preventDefault();
                                      const previousSlot = previousHintSlot(index);
                                      if (previousSlot >= 0) setActiveSlot(previousSlot);
                                    } else if (event.key === "Backspace") {
                                      event.preventDefault();
                                      const next = [...hintAnswer];
                                      if (value) {
                                        next[index] = value.slice(0, -1);
                                      } else {
                                        const previousSlot =
                                          previousHintSlot(index);
                                        if (previousSlot >= 0) {
                                          next[previousSlot] = (
                                            next[previousSlot] ?? ""
                                          ).slice(0, -1);
                                          setActiveSlot(previousSlot);
                                        }
                                      }
                                      setHintAnswer(next);
                                      setChecked(null);
                                    }
                                  }}
                                />
                              </label>
                            );

                          if (value.length === tailLength)
                            return (
                              <button
                                type="button"
                                className="ws hint-word is-done"
                                disabled={answerLocked}
                                key={`hint-w-${index}`}
                                aria-label={`Sửa từ ${index + 1}`}
                                style={slotStyle}
                                onClick={() => setActiveSlot(index)}
                              >
                                {tail}
                              </button>
                            );

                          return (
                            <button
                              type="button"
                              className="ws hint-word"
                              disabled={answerLocked}
                              key={`hint-w-${index}`}
                              aria-label={`Chuyển đến từ ${index + 1}`}
                              style={slotStyle}
                              onClick={() => setActiveSlot(index)}
                            >
                              {tail}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="practice-head typing-tools">
                      <span className="eyebrow">SỐ TỪ BỊ ẨN</span>
                      <div className="seg">
                        <button className="active">TB · 2–4</button>
                      </div>
                      <span className="pill">
                        {blankIndexes.length} ô · từ nội dung
                      </span>
                    </div>
                    <p className="mode-explainer">
                      Video không có từ mục tiêu, nên các ô được chọn từ nhóm từ
                      nội dung. Video vẫn phát nguyên segment.
                    </p>
                    <div
                      className="cloze cloze-slots wslots"
                      aria-label="Điền từ"
                    >
                      {words.map((word, index) => {
                        if (!blankIndexes.includes(index))
                          return (
                            <span className="tk" key={index}>
                              {word}
                            </span>
                          );

                        const value = fillAnswer[index] ?? "";
                        const slotStyle = {
                          "--n": word.length,
                        } as React.CSSProperties;
                        const characterTrack = (
                          <span
                            className="slot-character-track"
                            aria-hidden="true"
                          >
                            {Array.from(
                              { length: word.length },
                              (_, characterIndex) => (
                                <span
                                  className={
                                    characterIndex < value.length
                                      ? "slot-character is-typed"
                                      : "slot-character"
                                  }
                                  key={characterIndex}
                                >
                                  <span className="slot-letter">
                                    {value[characterIndex] ?? "\u00a0"}
                                  </span>
                                  <span className="slot-underline">_</span>
                                </span>
                              ),
                            )}
                            {index === (activeFillSlot ?? firstBlankIndex) && !answerLocked && (
                              <span
                                className="slot-caret"
                                style={{
                                  left: `${(Math.min(value.length, word.length) / word.length) * 100}%`,
                                }}
                              />
                            )}
                          </span>
                        );

                        if (index === (activeFillSlot ?? firstBlankIndex))
                          return (
                            <label
                              className={answerLocked ? "ws ws-active is-locked" : "ws ws-active is-cur"}
                              key={index}
                              style={slotStyle}
                            >
                              {characterTrack}
                              <input
                                ref={slotInputRef}
                                className={answerLocked ? "slot-capture" : "slot-capture is-cur"}
                                aria-label={`Từ ${index + 1}`}
                                disabled={answerLocked}
                                value={value}
                                maxLength={word.length}
                                autoComplete="off"
                                autoCapitalize="off"
                                spellCheck={false}
                                onChange={(event) => {
                                  const nextValue = event.target.value.slice(
                                    0,
                                    word.length,
                                  );
                                  setFillAnswer((current) => ({
                                    ...current,
                                    [index]: nextValue,
                                  }));
                                  setChecked(null);
                                  if (nextValue.length === word.length) {
                                    const nextSlot = nextBlankIndex(index);
                                    if (nextSlot >= 0)
                                      setActiveFillSlot(nextSlot);
                                  }
                                }}
                                onKeyDown={(event) => {
                                  if (
                                    matchesBinding(bindings["dictation.proceed"], event)
                                  ) {
                                    event.preventDefault();
                                    submitAttempt();
                                  } else if (
                                    matchesBinding(bindings["dictation.nextSlot"], event) &&
                                    !(event.key === " " && value.trim())
                                  ) {
                                    event.preventDefault();
                                    const nextSlot = nextBlankIndex(index);
                                    if (nextSlot >= 0)
                                      setActiveFillSlot(nextSlot);
                                  } else if (
                                    matchesBinding(bindings["dictation.previousSlot"], event)
                                  ) {
                                    event.preventDefault();
                                    const previousSlot =
                                      previousBlankIndex(index);
                                    if (previousSlot >= 0)
                                      setActiveFillSlot(previousSlot);
                                  } else if (
                                    event.key === " " && value.trim()
                                  ) {
                                    event.preventDefault();
                                    const nextSlot = nextBlankIndex(index);
                                    if (nextSlot >= 0)
                                      setActiveFillSlot(nextSlot);
                                  }
                                  if (event.key === "Backspace") {
                                    event.preventDefault();
                                    const previousSlot =
                                      previousBlankIndex(index);
                                    setFillAnswer((current) => {
                                      const next = { ...current };
                                      if (value) {
                                        next[index] = value.slice(0, -1);
                                      } else if (previousSlot >= 0) {
                                        next[previousSlot] = (
                                          next[previousSlot] ?? ""
                                        ).slice(0, -1);
                                      }
                                      return next;
                                    });
                                    if (!value && previousSlot >= 0)
                                      setActiveFillSlot(previousSlot);
                                    setChecked(null);
                                  }
                                }}
                              />
                            </label>
                          );

                        return (
                          <button
                            type="button"
                            className={value ? "ws is-done" : "ws"}
                            disabled={answerLocked}
                            key={index}
                            aria-label={
                              value
                                ? `Sửa từ ${index + 1}`
                                : `Chuyển đến từ ${index + 1}`
                            }
                            style={slotStyle}
                            onClick={() => setActiveFillSlot(index)}
                          >
                            {characterTrack}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
                <div className="action-row reference-actions">
                  <button
                    className="solid-button"
                    onClick={check}
                    disabled={!hasAttempt || answerLocked}
                  >
                    ✓ Kiểm tra
                  </button>
                  {!checked && !revealed && (
                    <button
                      className="replay-button"
                      onClick={replaySegment}
                    >
                      <span aria-hidden="true">↻</span> Nghe lại
                    </button>
                  )}
                  {!checked && !revealed && (
                    <button
                      className="quiet-button"
                      onClick={() => setRevealed(true)}
                    >
                      Xem đáp án
                    </button>
                  )}
                  {!checked && !revealed && editToggle}
                  <span className="keyboard-hint">
                    <kbd>{displayBinding(bindings["dictation.proceed"])}</kbd> để kiểm tra ·{" "}
                    <kbd>{displayBinding(bindings["dictation.replaySegment"])}</kbd> để nghe lại
                  </span>
                </div>
                {!checked && !revealed && segmentEditor}
              </article>
              )}
              {(checked || revealed) && (
                <article
                  className={
                    checked?.correct
                      ? "card dictation-result-card is-correct"
                      : "card dictation-result-card"
                  }
                  role="status"
                >
                  <div className="result-summary">
                    <div className="score-ring"><span>{checked?.correct ? "100%" : "—"}</span></div>
                    <div><h2>{checked?.correct ? "Chính xác!" : revealed && !checked ? "Đã hiện đáp án" : "Gần đúng — còn lỗi"}</h2><p>{checked?.correct ? "Câu khớp hoàn toàn với phụ đề." : checked ? `Thiếu ${checked.missing.length} từ · thừa ${checked.unexpected.length} từ` : "Đọc lại câu trước khi chuyển sang câu tiếp theo."}</p></div>
                  </div>
                  {(revealed || checked?.correct) && (
                    <>
                      <span className="eyebrow">
                        ĐỐI CHIẾU VỚI PHỤ ĐỀ ĐÃ SỬA
                      </span>
                      {practiceMode === "sentence" ? (
                        <div className="comparison-text dictation-word-comparison">
                          {withAnchoredTokens(groupComparisonCells(
                            checked
                              ? positionalAttemptSlots
                                ? dictationPositionalWordDiff(
                                    positionalAttemptSlots,
                                    segment.text,
                                  )
                                : dictationWordDiff(attempt, segment.text)
                              : (segment.text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) ?? []).map(
                                  (value) => ({ kind: "correct" as const, value }),
                                ),
                          ), segment.text).map((cell, index) => {
                            if (cell.anchor)
                              return (
                                <span className="comparison-cell is-correct" key={`anchor-${cell.value}-${index}`}>
                                  <span className="comparison-word is-correct is-anchor">{cell.value}</span>
                                </span>
                              );
                            // Part of speech colours the word chip; how the learner did is a separate line above it.
                            const gloss = showGloss && cell.kind !== "unexpected" ? glosses[cell.value.toLowerCase()] : undefined;
                            return (
                              <span className={`comparison-cell is-${cell.kind}`} key={`${cell.kind}-${cell.value}-${index}`}>
                                {cell.kind === "missing" && (
                                  <small className="comparison-note is-icon" role="img" aria-label="Chưa gõ từ này" title="Chưa gõ từ này">
                                    ✕
                                  </small>
                                )}
                                {cell.kind === "correction" && (
                                  <small className="comparison-note">
                                    <s>{cell.typed}</s>
                                  </small>
                                )}
                                <button
                                  type="button"
                                  className={`comparison-word is-${cell.kind}${gloss ? " has-gloss" : ""}`}
                                  aria-label={gloss ? glossLabel(cell.value, gloss) : undefined}
                                  data-pos={gloss?.posKey || undefined}
                                  onClick={() => void openWordLookup(cell.value)}
                                >
                                  {gloss ? <WordGlossBody value={cell.value} gloss={gloss} /> : cell.value}
                                </button>
                              </span>
                            );
                          })}
                          <span aria-hidden="true">
                            {segment.text.match(/[^A-Za-z']+$/)?.[0] ?? ""}
                          </span>
                        </div>
                      ) : (
                        <div className="comparison-text">{segment.text}</div>
                      )}
                      {practiceMode === "sentence" && (
                        <button type="button" className="quiet-button gloss-toggle" aria-pressed={showGloss} onClick={toggleGloss}>
                          {showGloss ? "Ẩn chú thích từ" : "Hiện chú thích từ"}
                        </button>
                      )}
                      {practiceMode === "sentence" && showGloss && (unlookedWords.length > 0 || lookupProgress) && (
                        <button
                          type="button"
                          className="quiet-button gloss-toggle"
                          title="Mở Cambridge trong một tab của cửa sổ trình duyệt điều khiển. Chỉ chạy khi mở app bằng npm run dev."
                          onClick={() => (lookupProgress ? (lookupRef.current?.abort(), setLookupProgress(null)) : void lookUpMissingWords(unlookedWords))}
                        >
                          {lookupProgress
                            ? `Đang tra Cambridge ${lookupProgress[0]}/${lookupProgress[1]}… Dừng`
                            : `Tra Cambridge cho ${unlookedWords.length} từ còn thiếu`}
                        </button>
                      )}
                      {lookupError && <span className="translation-import-error" role="alert">{lookupError}</span>}
                      {currentTranslation && (
                        <div className="dictation-translation-result">
                          <div className="translation-result-heading">
                            <span>VI</span>
                            <b>Bản dịch</b>
                          </div>
                          <p lang="vi">{currentTranslation}</p>
                        </div>
                      )}
                    </>
                  )}
                  <div className="result-actions">
                    <button
                      className="solid-button"
                      onClick={() => continueLesson(!checked?.correct)}
                    >
                      Câu tiếp theo →
                    </button>
                    <button
                      className="outline-button"
                      onClick={replaySegment}
                    >
                      Nghe lại
                    </button>
                    {!checked?.correct && (
                      <button className="outline-button" onClick={retryTyping}>
                        ↺ Gõ lại
                      </button>
                    )}
                    {editToggle}
                    {checked && !checked.correct && (
                      <>
                        <button
                          className="quiet-button"
                          onClick={replayAndRetry}
                        >
                          Nghe lại &amp; gõ lại
                        </button>
                        {!revealed && (
                          <button
                            className="text-button"
                            onClick={() => setRevealed(true)}
                          >
                            Xem đáp án
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  {segmentEditor}
                </article>
              )}
            </div>
            {asideVisible && <aside className="dictation-aside">
              <article className={`card dictation-settings-card${settingsPanelOpen ? "" : " is-collapsed"}`}>
                <button
                  type="button"
                  className="dictation-panel-toggle"
                  aria-expanded={settingsPanelOpen}
                  aria-label={`${settingsPanelOpen ? "Thu gọn" : "Mở rộng"} Cài đặt luyện`}
                  onClick={() => {
                    setSettingsPanelOpen((value) => !value);
                    focusAttemptInput();
                  }}
                >
                  <span className="eyebrow">CÀI ĐẶT LUYỆN</span>
                  <span className="dictation-panel-chevron" aria-hidden="true">⌃</span>
                </button>
                {settingsPanelOpen && <div className="dictation-panel-content">
                  <div className="dictation-setting-group">
                  <span className="dictation-setting-label">CHẾ ĐỘ</span>
                  <div className="seg practice-mode" aria-label="Chế độ luyện">
                    <button
                      className={practiceMode === "sentence" ? "active" : ""}
                      onClick={() => setPracticeMode("sentence")}
                    >
                      Cả câu
                    </button>
                    <button
                      className={practiceMode === "word" ? "active" : ""}
                      onClick={() => {
                        setPracticeMode("word");
                        setActiveFillSlot(firstBlankIndex);
                      }}
                    >
                      Điền từ
                    </button>
                  </div>
                  </div>
                {practiceMode === "sentence" && (
                  <div className="dictation-setting-group">
                    <span className="dictation-setting-label">GỢI Ý KHI GÕ</span>
                    <div className="seg" aria-label="Kiểu gõ">
                      {(
                        [
                          "free",
                          "word-frame",
                          "first-letter",
                        ] as DictationMode[]
                      ).map((mode) => (
                        <button
                          key={mode}
                          className={settings.mode === mode ? "active" : ""}
                          onClick={() => {
                            setSettings((value) => ({ ...value, mode }));
                            setActiveSlot(
                              mode === "first-letter"
                                ? Math.max(0, firstHintSlot)
                                : 0,
                            );
                          }}
                        >
                          {mode === "free"
                            ? "Tự do"
                            : mode === "word-frame"
                              ? "Khung từ"
                              : "Chữ đầu"}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="lenient-setting dictation-sidebar-toggle">
                  <button
                    className={
                      settings.ignoreCase || settings.ignorePunctuation
                        ? "toggle on"
                        : "toggle"
                    }
                    aria-label="Bỏ qua dấu câu và viết hoa"
                    aria-pressed={
                      settings.ignoreCase && settings.ignorePunctuation
                    }
                    onClick={() =>
                      setSettings((value) => ({
                        ...value,
                        ignoreCase: !value.ignoreCase,
                        ignorePunctuation: !value.ignorePunctuation,
                      }))
                    }
                  />
                  <div>
                    <b>Bỏ dấu câu &amp; chữ hoa</b>
                    <span>Chấm thoáng hơn với phụ đề tự động.</span>
                  </div>
                </div>
                </div>}
              </article>
              <article className={`card dictation-translation-card${translationPanelOpen ? "" : " is-collapsed"}`}>
                <div className="dictation-translation-head">
                  <button
                    type="button"
                    className="dictation-panel-toggle"
                    aria-expanded={translationPanelOpen}
                    aria-label={`${translationPanelOpen ? "Thu gọn" : "Mở rộng"} Bản dịch`}
                    onClick={() => setTranslationPanelOpen((value) => !value)}
                  >
                    <span className="eyebrow">BẢN DỊCH</span>
                    {translationTrack && <small aria-hidden="true">Đã nhập</small>}
                    <span className="dictation-panel-chevron" aria-hidden="true">⌃</span>
                  </button>
                </div>
                {translationPanelOpen && <>
                {translationTrack ? (
                  <div className="translation-loaded-state">
                    <span aria-hidden="true">✓</span>
                    <div>
                      <b>{translationTrack.sourceName}</b>
                      <small>{translationTrack.cues.length} câu đã khớp</small>
                    </div>
                  </div>
                ) : (
                  <div className="translation-card-intro">
                    <span aria-hidden="true">文</span>
                    <div>
                      <b>Thêm bản dịch tiếng Việt</b>
                      <small>Dùng AI bạn chọn, chỉ cần hai bước.</small>
                    </div>
                  </div>
                )}
                {translationError && (
                  <span className="translation-import-error" role="alert">{translationError}</span>
                )}
                <div className="translation-workflow translation-auto">
                  {autoTranslating ? (
                    <button
                      type="button"
                      className="translation-workflow-step"
                      onClick={() => { autoTranslateRef.current?.abort(); setAutoTranslating(null); }}
                    >
                      <span className="translation-step-number" aria-hidden="true">…</span>
                      <span>
                        <b>Đang dịch bằng AI</b>
                        <small>Có thể mở lại cửa sổ ChatGPT khi cần đăng nhập. Bấm để dừng.</small>
                      </span>
                      <i aria-hidden="true">Dừng</i>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="translation-workflow-step"
                        title="Chỉ chạy khi mở app bằng npm run dev."
                        onClick={() => void autoTranslate(true)}
                      >
                        <span className="translation-step-number" aria-hidden="true">✦</span>
                        <span>
                          <b>Tự động dịch bằng ChatGPT web</b>
                          <small>Tự dán prompt vào ChatGPT (Chrome đã đăng nhập) và nhập kết quả.</small>
                        </span>
                      </button>
                      <div className="translation-import-methods translation-import-single">
                        <button type="button" onClick={() => void autoTranslate(false)}>
                          <span aria-hidden="true">✦</span>
                          Dịch bằng AI đã cấu hình (API)
                        </button>
                      </div>
                    </>
                  )}
                  {autoTranslating && <TranslationProgress done={autoTranslating[0]} total={autoTranslating[1]} />}
                  <div className="translation-step-heading translation-manual-heading">
                    <b>Hoặc làm thủ công</b>
                  </div>
                </div>
                <div className="translation-workflow">
                  <button
                    type="button"
                    className="translation-copy-prompt translation-workflow-step"
                    aria-label="Sao chép prompt dịch"
                    onClick={() => void copyTranslationPrompt()}
                  >
                    <span className="translation-step-number">1</span>
                    <span>
                      <b>{translationPromptCopied ? "Đã sao chép prompt" : "Sao chép prompt dịch"}</b>
                      <small>{translationPromptCopied ? "Bây giờ gửi prompt này cho AI." : "Prompt đã chứa toàn bộ phụ đề và format JSON."}</small>
                    </span>
                    <i aria-hidden="true">{translationPromptCopied ? "✓" : "⌘C"}</i>
                  </button>
                  <div className="translation-step-heading">
                    <span className="translation-step-number">2</span>
                    <b>Nhập JSON AI trả về</b>
                  </div>
                  <div className="translation-import-methods">
                    <button
                      type="button"
                      className="translation-paste-button"
                      aria-label="Dán JSON trực tiếp"
                      aria-expanded={translationPasteOpen}
                      onClick={() => {
                        setTranslationPasteOpen((value) => !value);
                        setTranslationError("");
                      }}
                    >
                      <span aria-hidden="true">▤</span>
                      {translationPasteOpen ? "Đóng ô dán" : "Dán trực tiếp"}
                    </button>
                    <label className="translation-import-button">
                      <input
                        type="file"
                        accept=".json,application/json"
                        aria-label="Import bản dịch phụ đề"
                        onChange={(event) => void importTranslation(event)}
                      />
                      <span aria-hidden="true">↑</span>
                      {translationTrack ? "Thay file" : "Chọn file"}
                    </label>
                  </div>
                  {translationPasteOpen && (
                    <div className="translation-paste-panel">
                      <textarea
                        aria-label="JSON bản dịch"
                        value={translationJson}
                        onChange={(event) => setTranslationJson(event.target.value)}
                        placeholder='[{"segmentId":"...","startSeconds":0,"endSeconds":2,"text":"..."}]'
                        autoFocus
                      />
                      <div>
                        <button
                          type="button"
                          disabled={!translationJson.trim()}
                          onClick={importPastedTranslation}
                        >
                          Import bản dịch
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTranslationPasteOpen(false);
                            setTranslationJson("");
                            setTranslationError("");
                          }}
                        >
                          Hủy
                        </button>
                      </div>
                    </div>
                  )}
                </div>
                </>}
              </article>
              <article className="card">
                <span className="eyebrow">PHIÊN NÀY</span>
                <div className="dictation-stat">
                  <span>Đoạn đã xong</span>
                  <b>
                    {session.completed} / {lesson.segments.length}
                  </b>
                </div>
                <div className="dictation-stat">
                  <span>Đang luyện</span>
                  <b>Đoạn {session.segmentIndex + 1}</b>
                </div>
                <div className="dictation-stat">
                  <span>Chế độ</span>
                  <b>{practiceMode === "sentence" ? "Cả câu" : "Điền từ"}</b>
                </div>
              </article>
              <article className="card">
                <span className="eyebrow">CÁCH LUYỆN</span>
                <p>
                  Nghe trọn một câu, gõ lại, rồi kiểm tra hoặc xem đáp án trước
                  khi sang câu tiếp theo.
                </p>
                <button
                  className="text-button"
                  onClick={() => continueLesson(true)}
                >
                  Bỏ qua câu này
                </button>
              </article>
            </aside>}
          </div>
        </div>
        {selectedWord && (
          <div
            className="dictation-word-overlay"
            onMouseDown={(event) => {
              if (event.currentTarget === event.target) setSelectedWord(null);
            }}
          >
            <section
              className="dictation-word-popover"
              role="dialog"
              aria-modal="true"
              aria-labelledby="dictation-word-title"
            >
              <header>
                <div>
                  <h2 id="dictation-word-title">
                    {selectedWord.word?.lemma ?? selectedWord.token.toLocaleLowerCase()}
                  </h2>
                  <span className="dictation-word-ipa">
                    {selectedWord.word?.us && selectedWord.word.us !== "—"
                      ? selectedWord.word.us
                      : "Đang bổ sung IPA"}
                  </span>
                </div>
                <button
                  className="dictation-word-audio"
                  type="button"
                  onClick={speakSelectedWord}
                  aria-label={`Nghe ${selectedWord.word?.lemma ?? selectedWord.token}`}
                >
                  🔊
                </button>
                <button
                  className="dictation-word-close"
                  type="button"
                  onClick={() => setSelectedWord(null)}
                  aria-label="Đóng tra từ"
                >
                  ×
                </button>
              </header>
              {selectedWord.loading ? (
                <p className="dictation-word-loading">Đang tra từ…</p>
              ) : (
                <>
                  <span className="dictation-word-pos">
                    {selectedWord.word?.pos ?? "từ mới"}
                  </span>
                  <h3>
                    {!selectedWord.word || selectedWord.word.vi === "Chưa có nghĩa tiếng Việt"
                      ? "Chưa có nghĩa tiếng Việt trong dữ liệu hiện tại"
                      : senseLines(selectedWord.word.senses, selectedWord.word.vi).map(line => (
                          <span className="sense-line" key={line}>{line}</span>
                        ))}
                  </h3>
                  {selectedWord.word?.definition && (
                    <p className="dictation-word-definition">
                      {selectedWord.word.definition}
                    </p>
                  )}
                  {selectedWord.error && (
                    <p className="dictation-word-error">{selectedWord.error}</p>
                  )}
                  {/^[A-Za-z]+$/.test(selectedWord.token) && (() => {
                    const key = selectedWord.token.toLowerCase();
                    const entry = loadCambridgeLookups()[key];
                    const busy = popupLookup?.token === key && popupLookup.loading;
                    return (
                      <div className="dictation-word-cambridge">
                        {entry?.found && (
                          <p>
                            <b>Cambridge:</b> {entry.vi || "(chưa có nghĩa tiếng Việt)"}
                            {entry.lemma ? ` · dạng của "${entry.lemma}"` : ""}
                            {entry.pos ? ` · ${entry.pos}` : ""}
                          </p>
                        )}
                        {entry && !entry.found && <p>Cambridge không có từ này.</p>}
                        <button
                          className="quiet-button"
                          type="button"
                          disabled={busy}
                          title="Mở Cambridge trong một tab của cửa sổ trình duyệt điều khiển. Chỉ chạy khi mở app bằng npm run dev."
                          onClick={() => void lookUpPopupWord(key)}
                        >
                          {busy ? "Đang tra Cambridge…" : entry ? "Tra lại trên Cambridge" : "Tra trên Cambridge"}
                        </button>
                        {popupLookup?.token === key && popupLookup.error && (
                          <span className="translation-import-error" role="alert">{popupLookup.error}</span>
                        )}
                      </div>
                    );
                  })()}
                  <div className="dictation-word-context">
                    <span className="eyebrow">CÂU TRONG VIDEO</span>
                    <p>{segment.text}</p>
                    {selectedWord.word?.exampleVi && (
                      <em>{selectedWord.word.exampleVi}</em>
                    )}
                    <small>
                      {lesson.title} · {formatTime(segment.startSeconds)}
                    </small>
                  </div>
                  <div className="dictation-word-actions">
                    <button
                      className="solid-button"
                      type="button"
                      disabled={selectedWord.saved}
                      onClick={() => void saveSelectedWord()}
                    >
                      {selectedWord.saved ? "✓ Đã thêm vào bộ" : "+ Thêm vào bộ thẻ"}
                    </button>
                    <button
                      className="quiet-button"
                      type="button"
                      onClick={() => void studySelectedWord()}
                    >
                      ▣ Ôn ngay
                    </button>
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </section>
    </main>
  );
}
