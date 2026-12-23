import { useEffect, useMemo, useState } from 'react';
import { isAiConfigured, loadAiConfig } from '../../domain/aiConfig';
import {
  READING_PASSAGES,
  buildWordLookup,
  countWords,
  filterPassagesByLevel,
  lookupWordToken,
  tokenizePassage,
  type PassageLevel,
  type PassageLevelFilter,
  type ReadingPassage,
} from '../../domain/readingPassages';
import {
  deleteSavedPassage,
  loadSavedPassages,
  upsertSavedPassage,
} from '../../repositories/readingPassageRepository';
import type { Word } from '../../repositories/db';
import {
  fetchSimpleWikiPassage,
  generateReadingPassage,
  translatePassageWithAi,
  type PassageLength,
} from './passageGenerator';

const LEVELS: PassageLevelFilter[] = ['All', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const GEN_LEVELS: PassageLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const SPEEDS = [0.75, 1, 1.25] as const;
const TOPIC_SUGGESTIONS = ['Đời sống', 'Du lịch', 'Học tập', 'Công việc', 'Công nghệ', 'Sức khoẻ', 'Ẩm thực', 'Môi trường'];

type Direction = 'en-to-vi' | 'vi-to-en';
type Accent = 'en-US' | 'en-GB';

type InteractiveTextProps = {
  text: string;
  lookup: Map<string, Word>;
  onOpenWord: (word: Word) => void;
};

function InteractivePassageText({ text, lookup, onOpenWord }: InteractiveTextProps) {
  const tokens = useMemo(() => tokenizePassage(text), [text]);
  return (
    <p className="passage-body">
      {tokens.map((token, index) => {
        if (!token.isWord) return <span key={index}>{token.value}</span>;
        const matched = lookupWordToken(token.value, lookup);
        if (!matched) return <span key={index}>{token.value}</span>;
        return (
          <button
            key={index}
            type="button"
            className="passage-word-btn"
            onClick={() => onOpenWord(matched)}
            title={`${matched.lemma}${matched.vi ? ` — ${matched.vi}` : ''}`}
          >
            {token.value}
          </button>
        );
      })}
    </p>
  );
}

type SpeechToolbarProps = {
  text: string;
  accent: Accent;
  speed: (typeof SPEEDS)[number];
  isSpeaking: boolean;
  onAccentChange: (accent: Accent) => void;
  onSpeedChange: (speed: (typeof SPEEDS)[number]) => void;
  onSpeak: (text: string) => void;
  onStop: () => void;
};

function SpeechToolbar({
  text,
  accent,
  speed,
  isSpeaking,
  onAccentChange,
  onSpeedChange,
  onSpeak,
  onStop,
}: SpeechToolbarProps) {
  return (
    <div className="speaking-sample-bar">
      <div className="speaking-accent-group" role="group" aria-label="Giọng đọc đoạn văn">
        <button type="button" className={accent === 'en-US' ? 'active' : ''} onClick={() => onAccentChange('en-US')}>
          US
        </button>
        <button type="button" className={accent === 'en-GB' ? 'active' : ''} onClick={() => onAccentChange('en-GB')}>
          UK
        </button>
      </div>
      <div className="speed-control" role="group" aria-label="Tốc độ đọc đoạn văn">
        {SPEEDS.map((value) => (
          <button key={value} type="button" className={speed === value ? 'active' : ''} onClick={() => onSpeedChange(value)}>
            {value}×
          </button>
        ))}
      </div>
      {!isSpeaking ? (
        <button
          type="button"
          className="outline-button"
          disabled={!text.trim()}
          onClick={() => onSpeak(text)}
        >
          🔊 Nghe cả đoạn
        </button>
      ) : (
        <button type="button" className="outline-button is-active-stop" onClick={onStop}>
          ⏹ Dừng đọc
        </button>
      )}
    </div>
  );
}

type Props = {
  words: Word[];
  onOpenWord: (word: Word) => void;
  mode: 'passages' | 'custom';
};

export function PassageReader({ words, onOpenWord, mode }: Props) {
  const [savedPassages, setSavedPassages] = useState<ReadingPassage[]>(() => loadSavedPassages());
  const [level, setLevel] = useState<PassageLevelFilter>('All');
  const [activeId, setActiveId] = useState<string>(READING_PASSAGES[0].id);
  const [direction, setDirection] = useState<Direction>('en-to-vi');
  const [revealed, setRevealed] = useState(false);
  const [accent, setAccent] = useState<Accent>('en-US');
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [customText, setCustomText] = useState('');

  const [showCreator, setShowCreator] = useState(false);
  const [genLevel, setGenLevel] = useState<PassageLevel>('A2');
  const [genTopic, setGenTopic] = useState('');
  const [genLength, setGenLength] = useState<PassageLength>('medium');
  const [busyAction, setBusyAction] = useState<'ai' | 'wiki' | 'translate' | null>(null);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const aiConfig = loadAiConfig();
  const aiReady = isAiConfigured(aiConfig);

  const lookup = useMemo(() => buildWordLookup(words), [words]);
  const allPassages = useMemo(() => [...savedPassages, ...READING_PASSAGES], [savedPassages]);
  const passages = useMemo(() => filterPassagesByLevel(allPassages, level), [allPassages, level]);

  const foundIndex = passages.findIndex((item) => item.id === activeId);
  const safeIndex = foundIndex >= 0 ? foundIndex : 0;
  const current = passages[safeIndex];

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  };

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakText = (text: string) => {
    if (!text.trim() || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = accent;
    utterance.rate = speed;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const selectPassage = (passageId: string) => {
    stopSpeaking();
    setActiveId(passageId);
    setRevealed(false);
    setErrorMessage('');
    setStatusMessage('');
  };

  const changeLevel = (nextLevel: PassageLevelFilter) => {
    stopSpeaking();
    setLevel(nextLevel);
    const nextList = filterPassagesByLevel(allPassages, nextLevel);
    if (nextList.length) setActiveId(nextList[0].id);
    setRevealed(false);
  };

  const changeDirection = (nextDirection: Direction) => {
    stopSpeaking();
    setDirection(nextDirection);
    setRevealed(false);
  };

  const handleGenerateAi = async () => {
    if (!aiReady) {
      setErrorMessage('Chưa bật Trợ lý AI. Hãy vào Cài đặt → Trợ lí AI để nhập API key (OpenRouter/OpenAI hoặc server local).');
      return;
    }
    setBusyAction('ai');
    setErrorMessage('');
    setStatusMessage('');
    try {
      const created = await generateReadingPassage(aiConfig, {
        level: genLevel,
        topic: genTopic,
        length: genLength,
      });
      const updated = upsertSavedPassage(created);
      setSavedPassages(updated);
      setLevel('All');
      setActiveId(created.id);
      setRevealed(false);
      setStatusMessage(`Đã tạo và lưu bài "${created.title}".`);
      setShowCreator(false);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể tạo bài đọc bằng AI.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFetchWiki = async () => {
    setBusyAction('wiki');
    setErrorMessage('');
    setStatusMessage('');
    try {
      const fetched = await fetchSimpleWikiPassage();
      const updated = upsertSavedPassage(fetched);
      setSavedPassages(updated);
      setLevel('All');
      setDirection('en-to-vi');
      setActiveId(fetched.id);
      setRevealed(false);
      setStatusMessage(`Đã lấy bài "${fetched.title}" từ Simple English Wikipedia.`);
      setShowCreator(false);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể lấy bài từ Wikipedia.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTranslateCurrent = async () => {
    if (!current || !aiReady) {
      setErrorMessage('Cần bật AI trong Cài đặt → Trợ lí AI để dịch tự động bài Wikipedia.');
      return;
    }
    setBusyAction('translate');
    setErrorMessage('');
    try {
      const translated = await translatePassageWithAi(aiConfig, current);
      const updatedPassage: ReadingPassage = { ...current, ...translated };
      const updated = upsertSavedPassage(updatedPassage);
      setSavedPassages(updated);
      setRevealed(true);
      setStatusMessage('Đã dịch và lưu bản dịch tiếng Việt.');
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Không thể dịch bài đọc.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDeleteCurrent = () => {
    if (!current || (current.source !== 'ai' && current.source !== 'wiki')) return;
    stopSpeaking();
    const updated = deleteSavedPassage(current.id);
    setSavedPassages(updated);
    const remaining = filterPassagesByLevel([...updated, ...READING_PASSAGES], level);
    setActiveId(remaining[0]?.id ?? READING_PASSAGES[0].id);
    setRevealed(false);
    setStatusMessage('Đã xoá bài đọc đã lưu.');
  };

  if (mode === 'custom') {
    const wordTotal = countWords(customText);
    return (
      <article className="card passage-card">
        <div className="passage-custom-head">
          <span className="eyebrow">TỰ DÁN ĐOẠN VĂN TIẾNG ANH</span>
          {customText && (
            <button
              type="button"
              className="outline-button"
              onClick={() => {
                stopSpeaking();
                setCustomText('');
              }}
            >
              Xoá nội dung
            </button>
          )}
        </div>
        <textarea
          className="passage-custom-input"
          rows={5}
          aria-label="Dán đoạn văn tiếng Anh"
          placeholder="Dán bất kỳ đoạn văn tiếng Anh nào vào đây (bài báo, IELTS, email…) để nghe đọc mẫu và bấm tra từ vựng Oxford 3000 trong đoạn…"
          value={customText}
          onChange={(event) => setCustomText(event.target.value)}
        />
        <div className="passage-custom-toolbar">
          <span className="reading-counter">{wordTotal} từ</span>
          <SpeechToolbar
            text={customText}
            accent={accent}
            speed={speed}
            isSpeaking={isSpeaking}
            onAccentChange={setAccent}
            onSpeedChange={setSpeed}
            onSpeak={speakText}
            onStop={stopSpeaking}
          />
        </div>
        {customText.trim() && (
          <div className="passage-surface">
            <span className="eyebrow">BẤM VÀO TỪ ĐƯỢC TÔ SÁNG ĐỂ XEM THẺ TỪ</span>
            <InteractivePassageText text={customText} lookup={lookup} onOpenWord={onOpenWord} />
          </div>
        )}
      </article>
    );
  }

  const isSavedCurrent = current?.source === 'ai' || current?.source === 'wiki';

  return (
    <article className="card passage-card">
      <header className="passage-head">
        <div className="speaking-mode-switch" role="group" aria-label="Chế độ đọc đoạn văn">
          <button
            type="button"
            className={direction === 'en-to-vi' ? 'active' : ''}
            onClick={() => changeDirection('en-to-vi')}
          >
            Đọc Anh → Việt
          </button>
          <button
            type="button"
            className={direction === 'vi-to-en' ? 'active' : ''}
            onClick={() => changeDirection('vi-to-en')}
          >
            Dịch Việt → Anh
          </button>
        </div>

        <div className="passage-head-actions">
          <div className="reading-level-filters" role="group" aria-label="Lọc cấp độ đoạn văn">
            {LEVELS.map((item) => (
              <button
                key={item}
                type="button"
                className={level === item ? 'active' : ''}
                onClick={() => changeLevel(item)}
              >
                {item === 'All' ? 'Tất cả' : item}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={showCreator ? 'outline-button passage-add-btn active' : 'outline-button passage-add-btn'}
            onClick={() => {
              setShowCreator((value) => !value);
              setErrorMessage('');
            }}
          >
            {showCreator ? 'Đóng' : '+ Thêm bài mới'}
          </button>
        </div>
      </header>

      {showCreator && (
        <section className="passage-creator" aria-label="Thêm bài đọc mới">
          <div className="passage-creator-row">
            <div className="passage-creator-field">
              <span className="eyebrow">CẤP ĐỘ</span>
              <div className="reading-level-filters">
                {GEN_LEVELS.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className={genLevel === item ? 'active' : ''}
                    onClick={() => setGenLevel(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
            <div className="passage-creator-field">
              <span className="eyebrow">ĐỘ DÀI</span>
              <div className="reading-level-filters">
                {([['short', 'Ngắn'], ['medium', 'Vừa'], ['long', 'Dài']] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={genLength === id ? 'active' : ''}
                    onClick={() => setGenLength(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="passage-creator-field">
            <label htmlFor="passage-topic-input" className="eyebrow">CHỦ ĐỀ (TUỲ CHỌN)</label>
            <input
              id="passage-topic-input"
              type="text"
              placeholder="Ví dụ: Phỏng vấn xin việc, đi cà phê cuối tuần, AI trong học tập…"
              value={genTopic}
              onChange={(event) => setGenTopic(event.target.value)}
            />
            <div className="passage-topic-chips">
              {TOPIC_SUGGESTIONS.map((topic) => (
                <button key={topic} type="button" onClick={() => setGenTopic(topic)}>
                  {topic}
                </button>
              ))}
            </div>
          </div>

          <div className="passage-creator-actions">
            <button
              type="button"
              className="solid-button reading-reveal-btn"
              disabled={busyAction !== null}
              onClick={() => void handleGenerateAi()}
            >
              {busyAction === 'ai' ? 'Đang tạo bài bằng AI…' : '✨ Tạo bài đọc bằng AI'}
            </button>
            <button
              type="button"
              className="outline-button"
              disabled={busyAction !== null}
              onClick={() => void handleFetchWiki()}
            >
              {busyAction === 'wiki' ? 'Đang lấy từ Wikipedia…' : '🌐 Lấy bài từ Simple English Wikipedia'}
            </button>
          </div>
          {!aiReady && (
            <p className="passage-creator-note">
              Để dùng nút <b>Tạo bài đọc bằng AI</b>, hãy bật AI và nhập key trong <b>Cài đặt → Trợ lí AI</b>. Nút lấy bài từ <b>Simple English Wikipedia</b> dùng được ngay không cần key.
            </p>
          )}
        </section>
      )}

      {statusMessage && <div className="speaking-notice" role="status">{statusMessage}</div>}
      {errorMessage && <div className="speaking-error" role="alert">{errorMessage}</div>}

      <div className="passage-picker" role="group" aria-label="Danh sách đoạn văn">
        {passages.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            className={idx === safeIndex ? 'passage-pill active' : 'passage-pill'}
            onClick={() => selectPassage(item.id)}
          >
            <span className="passage-pill-level">{item.level}</span>
            <span>{direction === 'vi-to-en' ? item.titleVi : item.title}</span>
            {item.source === 'ai' && <span className="passage-source-tag">AI</span>}
            {item.source === 'wiki' && <span className="passage-source-tag">Wiki</span>}
          </button>
        ))}
      </div>

      {current && (
        <>
          <div className="reading-meta-row">
            <span className="pill pill-brand">
              {current.level} · {current.topic}
            </span>
            <span className="reading-counter">{countWords(current.en)} từ</span>
            <span className="reading-counter">
              Bài {safeIndex + 1} / {passages.length}
            </span>
            {current.sourceUrl && (
              <a
                className="passage-source-link"
                href={current.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Nguồn: Simple Wikipedia (CC BY-SA) ↗
              </a>
            )}
            {isSavedCurrent && (
              <button type="button" className="passage-delete-btn" onClick={handleDeleteCurrent}>
                Xoá bài đã lưu
              </button>
            )}
          </div>

          <h2 className="passage-title">
            {direction === 'vi-to-en' ? current.titleVi : current.title}
          </h2>

          {direction === 'en-to-vi' ? (
            <>
              <div className="passage-surface">
                <InteractivePassageText text={current.en} lookup={lookup} onOpenWord={onOpenWord} />
                <p className="passage-hint">Bấm vào từ được tô sáng để mở thẻ từ vựng (không ảnh hưởng lịch ôn).</p>
              </div>
              <SpeechToolbar
                text={current.en}
                accent={accent}
                speed={speed}
                isSpeaking={isSpeaking}
                onAccentChange={setAccent}
                onSpeedChange={setSpeed}
                onSpeak={speakText}
                onStop={stopSpeaking}
              />
              {revealed && (
                <div className="reading-answer" role="region" aria-label="Bản dịch tiếng Việt">
                  <span className="eyebrow">BẢN DỊCH TIẾNG VIỆT</span>
                  {current.vi ? (
                    <p className="passage-vi-body">{current.vi}</p>
                  ) : (
                    <div className="passage-missing-vi">
                      <p>Bài lấy từ Simple English Wikipedia chưa có bản dịch tiếng Việt.</p>
                      <button
                        type="button"
                        className="outline-button"
                        disabled={busyAction !== null}
                        onClick={() => void handleTranslateCurrent()}
                      >
                        {busyAction === 'translate' ? 'Đang dịch…' : '✨ Dịch sang tiếng Việt bằng AI'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="passage-surface">
                <span className="eyebrow">ĐOẠN TIẾNG VIỆT</span>
                {current.vi ? (
                  <p className="passage-vi-body">{current.vi}</p>
                ) : (
                  <div className="passage-missing-vi">
                    <p>Bài này chưa có bản dịch tiếng Việt.</p>
                    <button
                      type="button"
                      className="outline-button"
                      disabled={busyAction !== null}
                      onClick={() => void handleTranslateCurrent()}
                    >
                      {busyAction === 'translate' ? 'Đang dịch…' : '✨ Dịch sang tiếng Việt bằng AI'}
                    </button>
                  </div>
                )}
              </div>
              {revealed && (
                <div className="reading-answer" role="region" aria-label="Đáp án tiếng Anh">
                  <span className="eyebrow">ĐOẠN TIẾNG ANH MẪU</span>
                  <InteractivePassageText text={current.en} lookup={lookup} onOpenWord={onOpenWord} />
                  <SpeechToolbar
                    text={current.en}
                    accent={accent}
                    speed={speed}
                    isSpeaking={isSpeaking}
                    onAccentChange={setAccent}
                    onSpeedChange={setSpeed}
                    onSpeak={speakText}
                    onStop={stopSpeaking}
                  />
                </div>
              )}
            </>
          )}

          <div className="reading-controls">
            <button
              type="button"
              className="solid-button reading-reveal-btn"
              onClick={() => setRevealed((value) => !value)}
            >
              {direction === 'en-to-vi'
                ? revealed
                  ? 'Ẩn bản dịch'
                  : 'Hiện bản dịch tiếng Việt'
                : revealed
                  ? 'Ẩn đáp án tiếng Anh'
                  : 'Hiện đáp án tiếng Anh'}
            </button>
            <div className="reading-nav-group">
              <button
                type="button"
                className="outline-button"
                disabled={passages.length <= 1}
                onClick={() => selectPassage(passages[(safeIndex - 1 + passages.length) % passages.length].id)}
              >
                ← Bài trước
              </button>
              <button
                type="button"
                className="outline-button"
                disabled={passages.length <= 1}
                onClick={() => selectPassage(passages[(safeIndex + 1) % passages.length].id)}
              >
                Bài tiếp →
              </button>
            </div>
          </div>
        </>
      )}
    </article>
  );
}
