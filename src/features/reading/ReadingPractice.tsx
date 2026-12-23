import { useMemo, useState } from 'react';
import {
  collectReadingSentences,
  filterReadingSentences,
  pickRandomIndex,
  type ReadingLevelFilter,
} from '../../domain/readingSentences';
import type { Word } from '../../repositories/db';
import { PassageReader } from './PassageReader';

const LEVELS: ReadingLevelFilter[] = ['All', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

type ReadingTab = 'passages' | 'sentences' | 'custom';

type Props = {
  words: Word[];
  onOpenWord: (word: Word) => void;
};

export function ReadingPractice({ words, onOpenWord }: Props) {
  const [tab, setTab] = useState<ReadingTab>('passages');
  const [level, setLevel] = useState<ReadingLevelFilter>('All');
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [draft, setDraft] = useState('');

  const allSentences = useMemo(() => collectReadingSentences(words), [words]);
  const sentences = useMemo(() => filterReadingSentences(allSentences, level), [allSentences, level]);
  const wordById = useMemo(() => new Map(words.map((word) => [word.id, word])), [words]);

  const safeIndex = sentences.length ? index % sentences.length : 0;
  const current = sentences[safeIndex];
  const linkedWord = current ? wordById.get(current.wordId) : undefined;

  const moveTo = (nextIndex: number) => {
    setIndex(nextIndex);
    setRevealed(false);
    setDraft('');
  };

  const changeLevel = (nextLevel: ReadingLevelFilter) => {
    setLevel(nextLevel);
    moveTo(0);
  };

  const handleNext = () => {
    if (sentences.length <= 1) return;
    moveTo((safeIndex + 1) % sentences.length);
  };

  const handlePrev = () => {
    if (sentences.length <= 1) return;
    moveTo((safeIndex - 1 + sentences.length) % sentences.length);
  };

  const handleRandom = () => {
    if (sentences.length <= 1) return;
    moveTo(pickRandomIndex(sentences.length, safeIndex));
  };

  const speakSentence = (text: string, lang: 'en-GB' | 'en-US') => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang;
    window.speechSynthesis.speak(utterance);
  };

  return (
    <section className="reading-page">
      <div className="speaking-mode-switch reading-tab-switch" role="tablist" aria-label="Chọn dạng luyện đọc">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'passages'}
          className={tab === 'passages' ? 'active' : ''}
          onClick={() => setTab('passages')}
        >
          Đoạn văn dài
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'sentences'}
          className={tab === 'sentences' ? 'active' : ''}
          onClick={() => setTab('sentences')}
        >
          Dịch từng câu
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'custom'}
          className={tab === 'custom' ? 'active' : ''}
          onClick={() => setTab('custom')}
        >
          Tự dán đoạn
        </button>
      </div>

      {tab === 'passages' && <PassageReader words={words} onOpenWord={onOpenWord} mode="passages" />}
      {tab === 'custom' && <PassageReader words={words} onOpenWord={onOpenWord} mode="custom" />}

      {tab === 'sentences' && (
        <article className="card reading-practice-card">
          <header className="reading-practice-head">
            <div>
              <span className="eyebrow">LUYỆN DỊCH VIỆT → ANH</span>
            </div>
            <div className="reading-level-filters" role="group" aria-label="Lọc cấp độ câu luyện dịch">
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
          </header>

          {!current ? (
            <div className="reading-empty">
              <p>Chưa có cặp câu Việt – Anh phù hợp với bộ lọc này.</p>
            </div>
          ) : (
            <>
              <div className="reading-meta-row">
                <span className="pill pill-brand">{current.cefr}</span>
                <span className="reading-counter">
                  Câu {safeIndex + 1} / {sentences.length.toLocaleString('vi-VN')}
                </span>
                {linkedWord && (
                  <button
                    type="button"
                    className="reading-word-chip"
                    onClick={() => onOpenWord(linkedWord)}
                    title="Xem thẻ từ vựng (không ảnh hưởng lịch ôn)"
                  >
                    Từ gợi ý: <b>{current.lemma}</b>
                  </button>
                )}
              </div>

              <div className="reading-prompt">
                <span className="eyebrow">CÂU TIẾNG VIỆT</span>
                <p className="reading-vi-text">{current.vi}</p>
              </div>

              <div className="reading-draft-field">
                <label htmlFor="reading-en-draft">Tự gõ câu tiếng Anh của bạn (tuỳ chọn)</label>
                <textarea
                  id="reading-en-draft"
                  rows={2}
                  placeholder="Gõ thử bản dịch tiếng Anh rồi bấm Hiện đáp án để tự so sánh…"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                />
              </div>

              {revealed && (
                <div className="reading-answer" role="region" aria-label="Đáp án tiếng Anh">
                  <div className="reading-answer-head">
                    <span className="eyebrow">ĐÁP ÁN TIẾNG ANH</span>
                    <div className="reading-audio-actions">
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => speakSentence(current.en, 'en-GB')}
                        aria-label="Nghe câu mẫu UK"
                      >
                        🔊 UK
                      </button>
                      <button
                        type="button"
                        className="outline-button"
                        onClick={() => speakSentence(current.en, 'en-US')}
                        aria-label="Nghe câu mẫu US"
                      >
                        🔊 US
                      </button>
                    </div>
                  </div>
                  <p className="reading-en-text">{current.en}</p>
                </div>
              )}

              <div className="reading-controls">
                <button
                  type="button"
                  className="solid-button reading-reveal-btn"
                  onClick={() => setRevealed((value) => !value)}
                >
                  {revealed ? 'Ẩn đáp án' : 'Hiện đáp án'}
                </button>
                <div className="reading-nav-group">
                  <button type="button" className="outline-button" disabled={sentences.length <= 1} onClick={handlePrev}>
                    ← Câu trước
                  </button>
                  <button type="button" className="outline-button" disabled={sentences.length <= 1} onClick={handleRandom}>
                    Đổi câu ngẫu nhiên
                  </button>
                  <button type="button" className="outline-button" disabled={sentences.length <= 1} onClick={handleNext}>
                    Câu tiếp →
                  </button>
                </div>
              </div>
            </>
          )}
        </article>
      )}
    </section>
  );
}
