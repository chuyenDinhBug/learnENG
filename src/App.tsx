import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  db,
  ensureSeed,
  LISTENING_DECK_ID,
  OXFORD_5000_DECK_ID,
  OXFORD_DECK_ID,
  type DeckMembership,
  type Review,
  type Word,
} from "./repositories/db";
import { formatInterval, previewIntervals, type Rating } from "./domain/scheduler";
import { dictionaryAudioUrl } from "./domain/dictionaryAudio";
import { meaningDescription } from "./domain/wordPresentation";
import { senseLines } from "./domain/cambridgeEnrichment";
import { reviewStatus } from "./domain/reviewProgress";
import { wordLabel } from "./domain/wordLabel";
import { advanceSession, createReviewSession, skipSessionCard, type ReviewSession } from "./domain/reviewSession";
import { recordReview, reviewTimestamps, saveVisual } from "./features/review/reviewRepository";
import { studyStreak } from "./domain/studyStreak";
import { exportBackup, importBackup, parseBackup } from "./repositories/backup";
import { buildCarouselExamples, nextExampleIndex, previousExampleIndex } from "./domain/exampleCarousel";
import { isSafeMediaUrl } from "./features/review/resourceUrls";
import { isSupportedMediaFile, readMediaFile } from "./domain/mediaAttachment";
import { searchWebImages, type ImageResult } from "./features/review/imageSearch";
import { type DictationLesson } from './domain/dictation';
import { DictationLibrary } from './features/dictation/DictationLibrary';
import { DictationTrainer } from './features/dictation/DictationTrainer';
import { AiSettingsPanel } from './features/ai/AiSettingsPanel';
import { CambridgeEnrichmentPanel } from './features/enrichments/CambridgeEnrichmentPanel';
import { CambridgeCrawlPanel } from './features/enrichments/CambridgeCrawlPanel';
import {
  loadActiveDictationLesson,
  loadCurrentScreen,
  saveActiveDictationLesson,
  saveCurrentScreen,
  type StudyScreen,
} from './domain/navigationPersistence';
import { displayBinding, matchesBinding } from './domain/keybindings';
import { loadKeyBindings, saveKeyBindings } from './repositories/keybindingRepository';
import { KeyboardShortcutsPanel } from './features/settings/KeyboardShortcutsPanel';
import { ReadingPractice } from './features/reading/ReadingPractice';
import { SpeakingPractice } from './features/speaking/SpeakingPractice';
import { HomeDashboard } from './features/home/HomeDashboard';

type Screen = StudyScreen;
type Detail = "visual" | null;
const ratings: Array<{
  id: Rating;
  label: string;
  color: string;
}> = [
  { id: "again", label: "Lại", color: "danger" },
  { id: "hard", label: "Khó", color: "warning" },
  { id: "good", label: "Được", color: "teal" },
  { id: "easy", label: "Dễ", color: "success" },
];
const CEFR_RANK: Record<string, number> = { A1: 0, A2: 1, B1: 2, B2: 3, C1: 4, C2: 5 };
const DARK_KEY = "vocab-study:dark";
const SHOW_DEV_TOOLS = import.meta.env.DEV;

function loadDark(): boolean {
  try { return window.localStorage.getItem(DARK_KEY) === "1"; } catch { return false; }
}

/** Shortcuts must never fire while the learner is typing in a field. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target.isContentEditable;
}

export function App() {
  const [screen, setScreen] = useState<Screen>(loadCurrentScreen);
  const [session, setSession] = useState<ReviewSession | null>(null);
  const [dark, setDark] = useState(loadDark);
  const [loaded, setLoaded] = useState(false);
  const [streak, setStreak] = useState(0);
  const [reviewedToday, setReviewedToday] = useState(0);
  const ratingInFlight = useRef(false);
  const [word, setWord] = useState<Word | null>(null);
  const [words, setWords] = useState<Word[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [deckMemberships, setDeckMemberships] = useState<DeckMembership[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [detail, setDetail] = useState<Detail>(null);
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("All");
  const [dictationLesson, setDictationLesson] = useState<DictationLesson | null>(loadActiveDictationLesson);
  const [keyBindings, setKeyBindings] = useState<Record<string, string>>(loadKeyBindings);

  useEffect(() => saveCurrentScreen(screen), [screen]);
  useEffect(() => {
    try { window.localStorage.setItem(DARK_KEY, dark ? "1" : "0"); } catch { /* optional */ }
  }, [dark]);
  useEffect(() => saveActiveDictationLesson(dictationLesson), [dictationLesson]);

  useEffect(() => {
    void ensureSeed().then(async () => {
      const catalogue = await db.words.orderBy("lemma").toArray();
      setWords(catalogue);
      setReviews(await db.reviews.toArray());
      setDeckMemberships(await db.deckMemberships.toArray());
      setWord(catalogue[0] ?? null);
      await refreshStreak();
    }).finally(() => setLoaded(true));
  }, []);

  async function refreshStreak() {
    try {
      const timestamps = await reviewTimestamps();
      setStreak(studyStreak(timestamps));
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      setReviewedToday(timestamps.filter((ts) => ts >= startOfDay.getTime()).length);
    } catch {
      setStreak(0);
      setReviewedToday(0);
    }
  }


  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!session || !session.queue.length) return;
      if (isTypingTarget(event.target)) return;
      if (matchesBinding(keyBindings["review.exit"], event)) {
        setDetail(null);
        setSession(null);
      }
      if (matchesBinding(keyBindings["review.reveal"], event)) {
        event.preventDefault();
        setRevealed((value) => !value);
      }
      if (
        matchesBinding(keyBindings["review.examplePrevious"], event) ||
        matchesBinding(keyBindings["review.exampleNext"], event)
      ) {
        event.preventDefault();
        window.dispatchEvent(
          new Event(
            matchesBinding(keyBindings["review.examplePrevious"], event)
              ? 'flashcard-example-previous'
              : 'flashcard-example-next',
          ),
        );
      }
      for (let i = 0; i < ratings.length; i += 1) {
        if (revealed && session.mode !== 'browse' && matchesBinding(keyBindings[`review.rate${i + 1}`], event)) {
          event.preventDefault();
          void rate(ratings[i].id);
          break;
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function speak(lang: "en-GB" | "en-US") {
    if (!word) return;
    const speakWithBrowser = () => {
      if (!("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(word.lemma);
      utterance.lang = lang;
      window.speechSynthesis.speak(utterance);
    };
    const audioUrl = (lang === "en-GB" ? word.ukAudio : word.usAudio) || dictionaryAudioUrl(word.lemma, lang);
    if (!audioUrl) return speakWithBrowser();
    const audio = new Audio(audioUrl);
    audio.addEventListener("error", speakWithBrowser, { once: true });
    void audio.play().catch(speakWithBrowser);
  }

  async function rate(rating: Rating) {
    if (!word || ratingInFlight.current) return;
    // A fast double key press or double click must record only one review.
    ratingInFlight.current = true;
    try {
      await recordReview(word.id, rating);
      setReviews(await db.reviews.toArray());
      setRevealed(false);
      setDetail(null);
      if (!session) return;
      const nextSession = advanceSession(session, word.id, rating);
      setSession(nextSession);
      const nextId = nextSession.queue[0];
      if (nextId) {
        const next = await db.words.get(nextId);
        if (next) setWord(next);
      }
      void refreshStreak();
    } finally {
      ratingInFlight.current = false;
    }
  }

  async function advance() {
    if (!word || !session) return;
    const nextSession = skipSessionCard(session, word.id);
    setSession(nextSession);
    const nextId = nextSession.queue[0];
    if (!nextId) return;
    const next = await db.words.get(nextId);
    if (next) setWord(next);
  }

  const openWord = (selected: Word, mode: 'browse' | 'learn' = 'browse') => {
    setSession(createReviewSession([selected.id], mode));
    setWord(selected);
    setRevealed(false);
    setDetail(null);
  };
  const openReviewSession = (allowedWordIds?: string[]) => {
    const allowed = allowedWordIds ? new Set(allowedWordIds) : null;
    const ids = reviews
      .filter((review) => reviewStatus(review) === 'due' && (!allowed || allowed.has(review.wordId)))
      .sort((a, b) => a.dueAt - b.dueAt)
      .map((review) => review.wordId);
    const first = words.find((item) => item.id === ids[0]);
    if (!first) return;
    setWord(first);
    setRevealed(false);
    setDetail(null);
    setSession(createReviewSession(ids, 'review'));
  };
  const openNewSession = async (cefr?: string, allowedWordIds?: string[]) => {
    const studied = new Set(reviews.filter((review) => review.reps > 0).map((review) => review.wordId));
    const allowed = allowedWordIds ? new Set(allowedWordIds) : null;
    const chosen = words
      .filter((item) => !studied.has(item.id) && (!cefr || item.cefr === cefr) && (!allowed || allowed.has(item.id)))
      .sort((left, right) => (CEFR_RANK[left.cefr] ?? 9) - (CEFR_RANK[right.cefr] ?? 9) || left.lemma.localeCompare(right.lemma, 'en', { sensitivity: 'base' }))
      .slice(0, 10);
    if (!chosen[0]) return;
    setSession(createReviewSession(chosen.map((item) => item.id), 'learn'));
    setWord(chosen[0]);
    setRevealed(false);
    setDetail(null);
  };
  const refreshWords = async () => {
    setWords(await db.words.orderBy("lemma").toArray());
  };
  if (session && word)
    return (
      <FlashcardSession
        word={word}
        dark={dark}
        setDark={setDark}
        revealed={revealed}
        setRevealed={setRevealed}
        session={session}
        currentReview={reviews.find((item) => item.wordId === word.id)}
        keyBindings={keyBindings}
        learnThisWord={() => setSession(createReviewSession([word.id], 'learn'))}
        rate={rate}
        speak={speak}
        detail={detail}
        setDetail={setDetail}
        saveVisual={async (url, alt) => {
          await saveVisual(word.id, { url, alt });
          const updated = await db.words.get(word.id);
          if (updated) {
            setWord(updated);
            setWords((items) => items.map((item) => item.id === updated.id ? updated : item));
          }
        }}
        skip={() => void advance()}
        exit={() => { setSession(null); setRevealed(false); setDetail(null); }}
      />
    );

  if (dictationLesson)
    return (
      <DictationTrainer
        lesson={dictationLesson}
        onExit={() => setDictationLesson(null)}
        keyBindings={keyBindings}
        onVocabularyChanged={() => {
          void Promise.all([db.words.orderBy("lemma").toArray(), db.deckMemberships.toArray()]).then(
            ([catalogue, memberships]) => {
              setWords(catalogue);
              setDeckMemberships(memberships);
            },
          );
        }}
        onStudyWord={(selected) => {
          setWords((items) =>
            items.some((item) => item.id === selected.id)
              ? items
              : [...items, selected].sort((left, right) => left.lemma.localeCompare(right.lemma)),
          );
          setDictationLesson(null);
          setScreen("catalogue");
          openWord(selected, 'learn');
        }}
      />
    );

  const title =
    screen === "catalogue"
      ? "Kho từ Oxford 3000"
      : screen === "home"
        ? "Học hôm nay"
        : screen === "reading"
          ? "Học theo ngữ cảnh"
          : screen === "speaking"
            ? "Luyện nói"
            : screen === "listening"
              ? "Luyện nghe"
              : "Cài đặt";
  return (
    <main className={dark ? "study-app dark" : "study-app"}>
      <aside className="rail">
        <b className="logo">E</b>
        {(
          ["home", "catalogue", "reading", "speaking", "listening", "settings"] as Screen[]
        ).map((item) => (
          <button
            className={screen === item ? "rail-item active" : "rail-item"}
            key={item}
            onClick={() => setScreen(item)}
          >
            <span>
              {item === "home"
                ? "▣"
                : item === "catalogue"
                  ? "▤"
                  : item === "reading"
                    ? "▧"
                    : item === "speaking"
                      ? "◉"
                      : item === "listening"
                        ? "◖"
                        : "⚙"}
            </span>
            {item === "home"
              ? "Học"
              : item === "catalogue"
                ? "Kho từ"
                : item === "reading"
                  ? "Đọc"
                  : item === "speaking"
                    ? "Nói"
                    : item === "listening"
                      ? "Nghe"
                      : "Cài đặt"}
          </button>
        ))}
      </aside>
      <section className="main-view">
        <header className="app-head">
          <div>
            <h1>{title}</h1>
            <p>
              {screen === "catalogue"
                ? `${words.length.toLocaleString("vi-VN")} mục từ · danh sách tích hợp`
                : "Study Zone cá nhân của bạn"}
            </p>
          </div>
          <button
            className="icon-button"
            onClick={() => setDark((value) => !value)}
          >
            ◐
          </button>
        </header>
        {!loaded && (
          <div className="loading-banner" role="status">
            <span className="spinner" aria-hidden="true" />
            Đang chuẩn bị kho từ… Lần mở đầu tiên có thể mất vài giây.
          </div>
        )}
        {screen === "catalogue" && (
          <Catalogue
            words={words}
            query={query}
            setQuery={setQuery}
            level={level}
            setLevel={setLevel}
            select={openWord}
            reviews={reviews}
            reviewNow={openReviewSession}
            learnNew={openNewSession}
            deckMemberships={deckMemberships}
          />
        )}
        {screen === "home" && (
          <HomeDashboard
            words={words}
            reviews={reviews}
            streak={streak}
            reviewedToday={reviewedToday}
            onReviewNow={() => openReviewSession()}
            onPracticeAllLearned={(wordIds) => {
              const first = words.find((item) => wordIds.includes(item.id));
              if (!first) return;
              const shuffled = [...wordIds].sort(() => Math.random() - 0.5);
              const firstShuffled = words.find((item) => item.id === shuffled[0]) ?? first;
              setWord(firstShuffled);
              setRevealed(false);
              setDetail(null);
              setSession(createReviewSession(shuffled, 'browse'));
            }}
            onOpenWord={openWord}
          />
        )}
        {screen === "reading" && (
          <ReadingPractice words={words} onOpenWord={openWord} />
        )}
        {screen === "speaking" && (
          <SpeakingPractice words={words} onOpenWord={openWord} />
        )}
        {screen === "listening" && (
          <DictationLibrary
            start={(lesson) => {
              setScreen("listening");
              setDictationLesson(lesson);
            }}
          />
        )}
        {screen === "settings" && (
          <div className="settings-page">
            <KeyboardShortcutsPanel
              bindings={keyBindings}
              onChange={(next) => {
                setKeyBindings(next);
                saveKeyBindings(next);
              }}
            />
            <AiSettingsPanel />
            <BackupCard onRestored={() => window.location.reload()} />
            {SHOW_DEV_TOOLS && (
              <details className="card dev-tools">
                <summary>Công cụ nội dung (chỉ khi chạy dev)</summary>
                <CambridgeCrawlPanel onRefresh={refreshWords} />
                <CambridgeEnrichmentPanel allWords={words} onRefresh={refreshWords} />
              </details>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

function FlashcardSession({
  word,
  dark,
  setDark,
  revealed,
  setRevealed,
  session,
  currentReview,
  keyBindings,
  learnThisWord,
  rate,
  speak,
  detail,
  setDetail,
  saveVisual,
  skip,
  exit,
}: {
  word: Word;
  dark: boolean;
  setDark: (value: boolean) => void;
  revealed: boolean;
  setRevealed: (value: boolean) => void;
  session: ReviewSession;
  currentReview?: Review;
  keyBindings: Record<string, string>;
  learnThisWord: () => void;
  rate: (rating: Rating) => Promise<void>;
  speak: (lang: "en-GB" | "en-US") => void;
  detail: Detail;
  setDetail: (detail: Detail) => void;
  saveVisual: (url: string, alt: string) => Promise<void>;
  skip: () => void;
  exit: () => void;
}) {
  if (!session.queue.length) {
    return <SessionSummary session={session} dark={dark} exit={exit} />;
  }
  const intervals = previewIntervals(currentReview);
  const browsing = session.mode === 'browse';
  const deckLabel =
    word.source === 'Oxford 5000' || word.id.startsWith('oxford5k-')
      ? 'Oxford 5000'
      : word.source === 'Oxford 3000' || word.id.startsWith('oxford-')
        ? 'Oxford 3000'
        : 'Từ bài nghe';
  const current = session.completed + 1;
  const progress = session.total ? Math.round((session.completed / session.total) * 100) : 0;
  return (
    <main className={dark ? "study-app dark" : "study-app"}>
      <div className="session">
        <div className="session-bar">
          <button
            className="icon-button"
            onClick={exit}
            aria-label="Thoát phiên"
          >
            ×
          </button>
          <div>
            <b>Ôn thẻ · {deckLabel}</b>
            <span>{session.mode === 'learn' ? 'Học từ mới' : session.mode === 'review' ? 'Ôn đến hạn' : 'Xem thẻ'} · Phiên tập trung</span>
          </div>
          <div className="session-progress">
            <button className="skip-card" onClick={skip}>
              Bỏ qua →
            </button>
            <span>{current} / {session.total}</span>
            <i>
              <b style={{ width: `${progress}%` }} />
            </i>
            <button className="icon-button" onClick={() => setDark(!dark)}>
              ◐
            </button>
          </div>
        </div>
        <div className="session-body">
          <div className="session-main">
            <article
              className={revealed ? "flashcard is-flipped" : "flashcard"}
            >
              <div className="card-head">
                <span className="pill pill-brand">
                  {word.cefr} · {word.pos}
                </span>
                <span className="muted">{deckLabel}</span>
              </div>
          <h1 className="word-title">{wordLabel(word.lemma, word.pos)}</h1>
              <div className="pronunciation">
                <span>
                  <small>UK</small>
                  <b>{word.uk}</b>
                  <button onClick={() => speak("en-GB")} aria-label="Nghe UK" title="Nghe UK">🔊</button>
                </span>
                <span>
                  <small>US</small>
                  <b>{word.us}</b>
                  <button onClick={() => speak("en-US")} aria-label="Nghe US" title="Nghe US">🔊</button>
                </span>
              </div>
              <div className={word.visualUrl ? "image-slot" : "image-slot is-empty"}>
                {word.visualUrl ? <img src={word.visualUrl} alt={word.visualAlt || `Minh hoạ cho ${word.lemma}`} /> : <div><span>▧</span><b>Minh hoạ cho “{word.lemma}”</b><small>Thêm ảnh hoặc GIF để tạo gợi ý thị giác</small></div>}
              </div>
              <div className="card-back">
                <div className="definition">
                  <span className="eyebrow">NGHĨA</span>
                  <h2>
                    {word.vi === "Chưa có nghĩa tiếng Việt"
                      ? "Chưa có nghĩa Việt đã duyệt"
                      : senseLines(word.senses, word.vi).map(line => (
                          <span className="sense-line" key={line}>{line}</span>
                        ))}
                  </h2>
                  <p>{meaningDescription(word)}</p>
                  {word.context && <small className="usage-context">Ngữ cảnh hay gặp: {word.context}</small>}
                </div>
                <ExampleCarousel word={word} />
                <div className="card-actions">
                  <button
                    onClick={() =>
                      setDetail(detail === "visual" ? null : "visual")
                    }
                  >
                    + Thêm ảnh/GIF
                  </button>
                </div>
              </div>
              <button
                className="flip-button"
                onClick={() => setRevealed(!revealed)}
              >
                {revealed ? "Ẩn nghĩa" : "Hiện nghĩa"}
              </button>
            </article>
            {detail && <InlineDetail detail={detail} word={word} saveVisual={saveVisual} />}
            {revealed && browsing && (
              <div className="browse-note">
                <span>Đang xem thẻ — không ảnh hưởng lịch ôn.</span>
                <button className="outline-button" onClick={learnThisWord}>Học từ này →</button>
              </div>
            )}
            {revealed && !browsing && (
              <div className="rating-dock">
                <div className="rating-grid">
                  {ratings.map((rating, index) => (
                    <button
                      className={`rating ${rating.color}`}
                      key={rating.id}
                      onClick={() => void rate(rating.id)}
                    >
                      <b>{rating.label}</b>
                      <span>~{formatInterval(intervals[rating.id])}</span>
                      <kbd>{displayBinding(keyBindings[`review.rate${index + 1}`])}</kbd>
                    </button>
                  ))}
                </div>
                <div className="key-hint">
                  {[1, 2, 3, 4].map((index) => <kbd key={index}>{displayBinding(keyBindings[`review.rate${index}`])}</kbd>)} để đánh giá · <kbd>{displayBinding(keyBindings["review.reveal"])}</kbd> lật thẻ
                </div>
              </div>
            )}
          </div>
          <SessionStats session={session} review={currentReview} />
        </div>
      </div>
    </main>
  );
}

type Example = { context: string; sentence: string; vi: string };
const reviewedExamples: Record<string, Example[]> = {
  "snowball-n": [
    { context: "Trò chơi ngoài trời", sentence: "We had a snowball fight in the park.", vi: "Chúng tôi đã ném tuyết ở công viên." },
    { context: "Mùa đông", sentence: "The children rolled a snowball down the hill.", vi: "Bọn trẻ lăn một quả cầu tuyết xuống đồi." },
    { context: "Tin tức", sentence: "The small protest quickly snowballed into a larger movement.", vi: "Cuộc biểu tình nhỏ nhanh chóng lan rộng thành một phong trào lớn hơn." },
    { context: "Công việc", sentence: "If we wait, this minor problem could snowball.", vi: "Nếu chờ đợi, vấn đề nhỏ này có thể trở nên nghiêm trọng nhanh chóng." },
    { context: "Kế hoạch", sentence: "Her idea snowballed after friends started sharing it online.", vi: "Ý tưởng của cô ấy phát triển nhanh sau khi bạn bè bắt đầu chia sẻ nó trên mạng." },
  ],
};

function ExampleCarousel({ word }: { word: Word }) {
  const examples = reviewedExamples[word.id] ?? buildCarouselExamples(word);
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [word.id]);
  useEffect(() => {
    const next = () => setIndex(value => nextExampleIndex(value, examples.length));
    const previous = () => setIndex(value => previousExampleIndex(value, examples.length));
    window.addEventListener('flashcard-example-next', next);
    window.addEventListener('flashcard-example-previous', previous);
    return () => { window.removeEventListener('flashcard-example-next', next); window.removeEventListener('flashcard-example-previous', previous); };
  }, [examples.length]);
  if (!examples.length) return <section className="example-box example-empty"><span className="eyebrow">VÍ DỤ</span><p>Chưa có ví dụ đã duyệt cho từ này.</p><i>Nội dung đang được bổ sung; app không tự tạo ví dụ để tránh học sai ngữ cảnh.</i></section>;
  const example = examples[index];
  return <section className="example-box example-carousel"><header><span className="eyebrow">{example.context}</span><div><button onClick={() => setIndex(value => previousExampleIndex(value, examples.length))} aria-label="Ví dụ trước">‹</button><b>{index + 1} / {examples.length}</b><button onClick={() => setIndex(value => nextExampleIndex(value, examples.length))} aria-label="Ví dụ tiếp">›</button></div></header><p>“{example.sentence}”</p><i>{example.vi}</i><footer><div>{examples.map((item, dot) => <button key={item.sentence} className={dot === index ? "active" : ""} onClick={() => setIndex(dot)} aria-label={`Mở ví dụ ${dot + 1}`} />)}</div><span className="pill">← → đổi ví dụ</span></footer></section>;
}

function InlineDetail({
  detail,
  word,
  saveVisual,
}: {
  detail: Exclude<Detail, null>;
  word: Word;
  saveVisual: (url: string, alt: string) => Promise<void>;
}) {
  const [url, setUrl] = useState(word.visualUrl ?? '');
  const [alt, setAlt] = useState(word.visualAlt ?? `Minh hoạ cho ${word.lemma}`);
  const [error, setError] = useState('');
  const [imageQuery, setImageQuery] = useState(word.lemma);
  const [imageResults, setImageResults] = useState<ImageResult[]>([]);
  const [searching, setSearching] = useState(false);
  useEffect(() => { setUrl(word.visualUrl ?? ''); setAlt(word.visualAlt ?? `Minh hoạ cho ${word.lemma}`); setImageQuery(word.lemma); setImageResults([]); setError(''); }, [word.id, word.visualUrl, word.visualAlt, word.lemma]);
  return (
    <section className="inline-detail">
      <span className="eyebrow">MINH HOẠ TRỰC QUAN</span>
      <p>Dán URL HTTPS trực tiếp tới ảnh hoặc GIF; app chỉ lưu liên kết trên thiết bị này.</p>
      <div className="visual-form"><div className="web-image-search"><input value={imageQuery} onChange={(event) => setImageQuery(event.target.value)} placeholder="Tìm ảnh trên web" aria-label="Tìm ảnh trên web" /><button className="quiet-small" disabled={searching || !imageQuery.trim()} onClick={() => { setSearching(true); setError(''); void searchWebImages(imageQuery).then(setImageResults).catch((reason: Error) => setError(reason.message)).finally(() => setSearching(false)); }}>{searching ? 'Đang tìm…' : 'Tìm web'}</button></div>{imageResults.length > 0 && <div className="image-results">{imageResults.map((result) => <button key={result.url} className="image-result" onClick={() => { setUrl(result.url); setAlt(result.title); void saveVisual(result.url, result.title).then(() => setError('Đã gắn ảnh từ web vào thẻ.')); }}><img src={result.url} alt="" /><span>{result.title}</span></button>)}</div>}<input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="Hoặc dán URL ảnh/GIF" aria-label="URL ảnh hoặc GIF" /><label className="browse-media">Browse ảnh/GIF từ máy<input type="file" accept="image/*" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (!isSupportedMediaFile(file)) { setError('Chỉ nhận tệp ảnh hoặc GIF.'); return; } void readMediaFile(file).then((dataUrl) => { setUrl(dataUrl); setError('Đã chọn ảnh; bấm Lưu minh hoạ để gắn vào thẻ.'); }).catch((reason: Error) => setError(reason.message)); }} /></label><input value={alt} onChange={(event) => setAlt(event.target.value)} placeholder="Mô tả ảnh" aria-label="Mô tả ảnh" /><button className="quiet-small" onClick={() => { if (!url.startsWith('data:image/') && !isSafeMediaUrl(url)) { setError('Dùng Browse ảnh/GIF hoặc URL HTTPS trực tiếp tới ảnh JPG, PNG, WebP, AVIF hoặc GIF.'); return; } void saveVisual(url, alt).then(() => setError('Đã lưu minh hoạ.')); }}>Lưu minh hoạ</button></div>
      {error && <small>{error}</small>}
    </section>
  );
}

function SessionStats({ session, review }: { session: ReviewSession; review?: Review }) {
  const rated = session.completed + session.again;
  const elapsedSeconds = Math.max(0, Math.round((Date.now() - session.startedAt) / 1000));
  const pace = rated ? `${Math.max(1, Math.round(elapsedSeconds / rated))} s / thẻ` : '—';
  return (
    <aside className="session-aside">
      <section className="stat-card">
        <span className="eyebrow">PHIÊN NÀY</span>
        <dl>
          <div>
            <dt>
              <i className="dot success" />
              Đã chấm
            </dt>
            <dd>{session.completed}</dd>
          </div>
          <div>
            <dt>
              <i className="dot danger" />
              Lại
            </dt>
            <dd>{session.again}</dd>
          </div>
          <div>
            <dt>Còn lại</dt>
            <dd>{session.remaining}</dd>
          </div>
          <div>
            <dt>Tốc độ</dt>
            <dd>{pace}</dd>
          </div>
        </dl>
      </section>
      <section className="stat-card">
        <span className="eyebrow">THẺ NÀY</span>
        <dl>
          <div>
            <dt>Đã gặp</dt>
            <dd>{review?.reps ?? 0} lần</dd>
          </div>
          <div>
            <dt>Độ ổn định</dt>
            <dd>{review?.fsrs?.stability ? `${review.fsrs.stability.toFixed(1)} ngày` : '—'}</dd>
          </div>
          <div>
            <dt>Độ khó</dt>
            <dd>{review?.fsrs?.difficulty ? `${review.fsrs.difficulty.toFixed(1)} / 10` : '—'}</dd>
          </div>
        </dl>
      </section>
      <section className="streak-note">
        ♨{" "}
        <span>
          Còn {session.remaining} thẻ trong phiên này.
        </span>
      </section>
    </aside>
  );
}

function formatElapsed(ms: number): string {
  const seconds = Math.max(1, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} giây`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes} phút ${rest} giây` : `${minutes} phút`;
}

function SessionSummary({ session, dark, exit }: { session: ReviewSession; dark: boolean; exit: () => void }) {
  const elapsed = formatElapsed(Date.now() - session.startedAt);
  return (
    <main className={dark ? "study-app dark" : "study-app"}>
      <section className="session-summary card">
        <span className="eyebrow">HOÀN THÀNH PHIÊN</span>
        <h1>Đã xử lý {session.completed} thẻ</h1>
        <p>{session.again} lần chọn Lại · {session.skipped} thẻ bỏ qua · {elapsed}.</p>
        <button className="solid-button" onClick={exit} autoFocus>Xong</button>
      </section>
    </main>
  );
}

function Catalogue({
  words,
  query,
  setQuery,
  level,
  setLevel,
  select,
  reviews,
  reviewNow,
  learnNew,
  deckMemberships,
}: {
  words: Word[];
  query: string;
  setQuery: (value: string) => void;
  level: string;
  setLevel: (value: string) => void;
  select: (word: Word) => void;
  reviews: Review[];
  reviewNow: (allowedWordIds?: string[]) => void;
  learnNew: (cefr?: string, allowedWordIds?: string[]) => Promise<void>;
  deckMemberships: DeckMembership[];
}) {
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState("all");
  const [deckId, setDeckId] = useState(OXFORD_DECK_ID);
  const size = 40;
  const now = Date.now();
  const deckWordIds = useMemo(
    () => new Set(deckMemberships.filter((membership) => membership.deckId === deckId).map((membership) => membership.wordId)),
    [deckId, deckMemberships],
  );
  const deckWords = useMemo(
    () => words.filter((word) => deckWordIds.has(word.id)),
    [deckWordIds, words],
  );
  const reviewByWord = new Map(reviews.map((review) => [review.wordId, review]));
  const statusFor = (word: Word) => {
    return reviewStatus(reviewByWord.get(word.id), now);
  };
  const found = useMemo(
    () =>
      deckWords.filter(
        (word) =>
          (level === "All" || word.cefr === level) &&
          (status === "all" || statusFor(word) === status) &&
          `${word.lemma} ${word.pos}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
      ),
    [deckWords, query, level, status, reviews],
  );
  useEffect(() => setPage(0), [query, level, status, deckId]);
  const pages = Math.max(1, Math.ceil(found.length / size));
  const visible = found.slice(page * size, (page + 1) * size);
  const due = reviews.filter((review) => deckWordIds.has(review.wordId) && reviewStatus(review, now) === 'due').length;
  const newCount = deckWords.filter((word) => statusFor(word) === 'new' && (level === "All" || word.cefr === level)).length;
  const nextReview = reviews.filter((review) => deckWordIds.has(review.wordId) && review.reps > 0 && review.dueAt > now).sort((a, b) => a.dueAt - b.dueAt)[0];
  const activeLevels = useMemo(
    () =>
      deckId === OXFORD_5000_DECK_ID
        ? ["B1", "B2", "C1"]
        : ["A1", "A2", "B1", "B2"],
    [deckId],
  );
  return (
    <>
      <section className="deck-switcher" aria-label="Bộ từ">
        <button
          className={deckId === OXFORD_DECK_ID ? "active" : ""}
          onClick={() => { setDeckId(OXFORD_DECK_ID); setLevel("All"); }}
        >
          <span>Oxford 3000</span>
          <b>{deckMemberships.filter((membership) => membership.deckId === OXFORD_DECK_ID).length.toLocaleString("vi-VN")}</b>
        </button>
        <button
          className={deckId === OXFORD_5000_DECK_ID ? "active" : ""}
          onClick={() => { setDeckId(OXFORD_5000_DECK_ID); setLevel("All"); }}
        >
          <span>Oxford 5000</span>
          <b>{deckMemberships.filter((membership) => membership.deckId === OXFORD_5000_DECK_ID).length.toLocaleString("vi-VN")}</b>
        </button>
        <button
          className={deckId === LISTENING_DECK_ID ? "active" : ""}
          onClick={() => { setDeckId(LISTENING_DECK_ID); setLevel("All"); }}
        >
          <span>Từ từ bài nghe</span>
          <b>{deckMemberships.filter((membership) => membership.deckId === LISTENING_DECK_ID).length.toLocaleString("vi-VN")}</b>
        </button>
      </section>
      <section className="catalogue-hero">
        <div className="catalogue-count">
          <span className="ring-number">
            {deckWords.length.toLocaleString("vi-VN")}
          </span>
          <div>
            <b>
              {deckId === OXFORD_DECK_ID
                ? "mục từ Oxford 3000"
                : deckId === OXFORD_5000_DECK_ID
                  ? "mục từ Oxford 5000 (mở rộng)"
                  : "từ đã lưu từ bài nghe"}
            </b>
            <p>
              {deckId === OXFORD_DECK_ID
                ? "Danh mục chính thức · A1 đến B2 · lưu trên thiết bị"
                : deckId === OXFORD_5000_DECK_ID
                  ? "Danh mục mở rộng chính thức · B2 đến C1 · lưu trên thiết bị"
                  : "Bộ cá nhân · dùng chung dữ liệu từ với Oxford khi trùng"}
            </p>
          </div>
        </div>
      </section>
      <section className="study-inboxes">
        <article className="study-inbox due-inbox">
          <span className="eyebrow">ÔN NGAY</span>
          <h2>{due ? `${due} từ sẵn sàng` : "Không có từ đến hạn"}</h2>
          <p>{nextReview ? `Từ tiếp theo: ${new Date(nextReview.dueAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}.` : "Khi một từ đến hạn, nó sẽ xuất hiện ở đây."}</p>
          <button className="solid-button" disabled={!due} onClick={() => reviewNow([...deckWordIds])}>Ôn ngay →</button>
        </article>
        <article className="study-inbox new-inbox">
          <span className="eyebrow">HỌC MỚI</span>
          <h2>{newCount.toLocaleString('vi-VN')} từ chưa học</h2>
          <p>{level === "All" ? "Chọn một nhóm 10 từ để bắt đầu lịch FSRS." : `Bắt đầu với 10 từ ${level} tiếp theo.`}</p>
          <button className="outline-button" disabled={!newCount} onClick={() => void learnNew(level === "All" ? undefined : level, deckWords.map((word) => word.id))}>Học 10 từ →</button>
        </article>
      </section>
      <section className="cefr-overview card">
        <header><span className="eyebrow">TIẾN ĐỘ THEO CẤP ĐỘ</span><span>Chọn cấp độ để học mới hoặc tra cứu</span></header>
        <div>
          {activeLevels.map((cefr) => {
            const group = deckWords.filter((word) => word.cefr === cefr);
            const summary = group.reduce((acc, word) => ({ ...acc, [statusFor(word)]: acc[statusFor(word)] + 1 }), { new: 0, learning: 0, due: 0, scheduled: 0 });
            return <button className={level === cefr ? "cefr-summary active" : "cefr-summary"} key={cefr} onClick={() => setLevel(cefr)}><b>{cefr}</b><span>{summary.new} chưa học</span><small>{summary.learning + summary.scheduled} đang học · {summary.due} ôn ngay</small></button>;
          })}
        </div>
      </section>
      <section className="catalogue-tools">
        <label className="search-field">
          <span>⌕</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Tìm từ hoặc loại từ…"
          />
        </label>
        <div className="level-filters">
          {["All", ...activeLevels].map((item) => (
            <button
              className={level === item ? "active" : ""}
              key={item}
              onClick={() => setLevel(item)}
            >
              {item === "All" ? "Tất cả" : item}
              <span>
                {item === "All"
                  ? deckWords.length
                  : deckWords.filter((word) => word.cefr === item).length}
              </span>
            </button>
          ))}
        </div>
        <div className="status-filters" aria-label="Trạng thái học">
          {[['all', 'Tất cả'], ['new', 'Chưa học'], ['learning', 'Đang học'], ['due', 'Ôn ngay'], ['scheduled', 'Đã lên lịch']].map(([id, label]) => <button className={status === id ? "active" : ""} key={id} onClick={() => setStatus(id)}>{label}</button>)}
        </div>
      </section>
      <section className="catalogue-list card">
        <div className="catalogue-list-head">
          <span>{found.length.toLocaleString("vi-VN")} kết quả</span>
          <span>Nhấn một từ để mở thẻ học</span>
        </div>
        {visible.map((item, index) => (
          <button
            className="word-row"
            key={item.id}
            onClick={() => select(item)}
          >
            <span className="row-index">
              {String(page * size + index + 1).padStart(4, "0")}
            </span>
            <b>{item.lemma}</b>
            <span className="word-pos">{item.pos}</span>
            <span className={`level-tag ${item.cefr.toLowerCase()}`}>
              {item.cefr}
            </span>
            <span className="review-status">{{ new: "Chưa học", learning: "Đang học", due: "Ôn ngay", scheduled: "Đã lên lịch" }[statusFor(item)]}</span>
            <span className="row-arrow">→</span>
          </button>
        ))}
        {!visible.length && (
          <div className="empty-catalogue">Không tìm thấy từ phù hợp.</div>
        )}
        <footer className="catalogue-pagination">
          <button
            disabled={page === 0}
            onClick={() => setPage((value) => value - 1)}
          >
            ← Trước
          </button>
          <span>
            Trang {page + 1} / {pages}
          </span>
          <button
            disabled={page + 1 >= pages}
            onClick={() => setPage((value) => value + 1)}
          >
            Sau →
          </button>
        </footer>
      </section>
    </>
  );
}

function BackupCard({ onRestored }: { onRestored: () => void }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const backup = await exportBackup();
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `vocab-study-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage(`Đã xuất ${backup.reviews.length} lịch ôn và ${backup.words.length} mục từ.`);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Không thể xuất dữ liệu.');
    } finally {
      setBusy(false);
    }
  };
  const restore = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!window.confirm('Khôi phục sẽ thay toàn bộ tiến độ hiện tại bằng dữ liệu trong file. Tiếp tục?')) return;
    setBusy(true);
    try {
      await importBackup(parseBackup(JSON.parse(await file.text())));
      setMessage('Đã khôi phục dữ liệu. Đang tải lại…');
      onRestored();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'File sao lưu không hợp lệ.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <article className="card settings-card backup-card">
      <h2>Dữ liệu trên thiết bị</h2>
      <p>Tiến độ và cấu hình được lưu cục bộ trong trình duyệt. Xuất file định kỳ để không mất tiến độ khi xoá dữ liệu trình duyệt hoặc đổi máy.</p>
      <div className="backup-actions">
        <button className="solid-button" disabled={busy} onClick={() => void download()}>Xuất dữ liệu</button>
        <label className={busy ? "outline-button is-disabled" : "outline-button"}>
          Khôi phục từ file
          <input type="file" accept="application/json,.json" disabled={busy} onChange={(event) => void restore(event)} hidden />
        </label>
      </div>
      {message && <small role="status">{message}</small>}
    </article>
  );
}
