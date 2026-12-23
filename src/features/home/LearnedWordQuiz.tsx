import { useState, type FormEvent } from 'react';
import {
  buildQuizQuestions,
  checkTypedWordAnswer,
  formatLemma,
  type QuizMode,
  type QuizQuestion,
} from '../../domain/learnedWordQuiz';
import type { Word } from '../../repositories/db';

const COUNT_OPTIONS = [5, 10, 20] as const;

type Props = {
  learnedWords: Word[];
  allWords: Word[];
  onOpenWord: (word: Word) => void;
};

type QuizResult = {
  word: Word;
  correct: boolean;
  userAnswer: string;
};

export function LearnedWordQuiz({ learnedWords, allWords, onOpenWord }: Props) {
  const [mode, setMode] = useState<QuizMode>('en-to-vi');
  const [count, setCount] = useState<number>(10);
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [index, setIndex] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [answered, setAnswered] = useState(false);
  const [results, setResults] = useState<QuizResult[]>([]);

  const startQuiz = (pool: Word[] = learnedWords, nextCount = count) => {
    const built = buildQuizQuestions(pool, allWords, Math.max(1, nextCount));
    if (!built.length) return;
    setQuestions(built);
    setIndex(0);
    setSelectedId(null);
    setTyped('');
    setAnswered(false);
    setResults([]);
  };

  const exitQuiz = () => {
    setQuestions(null);
    setIndex(0);
    setSelectedId(null);
    setTyped('');
    setAnswered(false);
    setResults([]);
  };

  const speakWord = (word: Word, lang: 'en-US' | 'en-GB' = 'en-US') => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(formatLemma(word.lemma));
    utterance.lang = lang;
    window.speechSynthesis.speak(utterance);
  };

  if (!learnedWords.length) {
    return (
      <article className="card quiz-card">
        <span className="eyebrow">KIỂM TRA TỪ ĐÃ HỌC</span>
        <h3>Chưa có từ nào đã học</h3>
        <p className="quiz-empty-text">
          Hãy học và chấm điểm một vài từ trong mục <b>Kho từ</b> trước, sau đó quay lại đây để tự ôn và kiểm tra nhé.
        </p>
      </article>
    );
  }

  if (!questions) {
    return (
      <article className="card quiz-card">
        <header className="quiz-setup-head">
          <div>
            <span className="eyebrow">KIỂM TRA TỪ ĐÃ HỌC</span>
            <h3>Tự kiểm tra {learnedWords.length} từ đã học</h3>
          </div>
          <span className="quiz-note-pill">Không ảnh hưởng lịch ôn FSRS</span>
        </header>

        <div className="quiz-setup-row">
          <div className="quiz-setup-field">
            <span className="eyebrow">KIỂU KIỂM TRA</span>
            <div className="speaking-mode-switch" role="group" aria-label="Kiểu kiểm tra từ đã học">
              <button type="button" className={mode === 'en-to-vi' ? 'active' : ''} onClick={() => setMode('en-to-vi')}>
                Anh → Việt
              </button>
              <button type="button" className={mode === 'vi-to-en' ? 'active' : ''} onClick={() => setMode('vi-to-en')}>
                Việt → Anh
              </button>
              <button type="button" className={mode === 'type-en' ? 'active' : ''} onClick={() => setMode('type-en')}>
                Tự gõ từ
              </button>
            </div>
          </div>

          <div className="quiz-setup-field">
            <span className="eyebrow">SỐ CÂU</span>
            <div className="reading-level-filters" role="group" aria-label="Số câu kiểm tra">
              {COUNT_OPTIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={count === item ? 'active' : ''}
                  onClick={() => setCount(item)}
                >
                  {item}
                </button>
              ))}
              <button
                type="button"
                className={count === learnedWords.length ? 'active' : ''}
                onClick={() => setCount(learnedWords.length)}
              >
                Tất cả ({learnedWords.length})
              </button>
            </div>
          </div>
        </div>

        <div>
          <button type="button" className="solid-button quiz-start-btn" onClick={() => startQuiz()}>
            Bắt đầu kiểm tra →
          </button>
        </div>
      </article>
    );
  }

  const finished = index >= questions.length;
  if (finished) {
    const correctCount = results.filter((item) => item.correct).length;
    const accuracy = Math.round((correctCount / results.length) * 100);
    const wrongWords = results.filter((item) => !item.correct).map((item) => item.word);

    return (
      <article className="card quiz-card">
        <header className="quiz-setup-head">
          <div>
            <span className="eyebrow">KẾT QUẢ KIỂM TRA</span>
            <h3>
              Đúng {correctCount} / {results.length} câu ({accuracy}%)
            </h3>
          </div>
          <button type="button" className="outline-button" onClick={exitQuiz}>
            Đổi cấu hình
          </button>
        </header>

        {wrongWords.length > 0 ? (
          <div className="quiz-wrong-list">
            <span className="eyebrow">CÁC TỪ CẦN XEM LẠI ({wrongWords.length})</span>
            <ul>
              {wrongWords.map((item) => (
                <li key={item.id}>
                  <button type="button" className="quiz-wrong-word" onClick={() => onOpenWord(item)}>
                    <b>{formatLemma(item.lemma)}</b>
                    <span>{item.vi}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="quiz-perfect-text">Xuất sắc! Bạn trả lời đúng toàn bộ các từ trong lượt kiểm tra này.</p>
        )}

        <div className="quiz-actions">
          {wrongWords.length > 0 && (
            <button
              type="button"
              className="solid-button quiz-start-btn"
              onClick={() => startQuiz(wrongWords, wrongWords.length)}
            >
              Kiểm tra lại {wrongWords.length} từ sai
            </button>
          )}
          <button type="button" className="outline-button" onClick={() => startQuiz()}>
            Kiểm tra lượt mới
          </button>
        </div>
      </article>
    );
  }

  const current = questions[index];
  const lastResult = answered ? results[results.length - 1] : null;

  const chooseOption = (option: Word) => {
    if (answered) return;
    const isCorrect = option.id === current.word.id;
    setSelectedId(option.id);
    setAnswered(true);
    setResults((prev) => [
      ...prev,
      {
        word: current.word,
        correct: isCorrect,
        userAnswer: mode === 'en-to-vi' ? option.vi : formatLemma(option.lemma),
      },
    ]);
  };

  const submitTyped = (event: FormEvent) => {
    event.preventDefault();
    if (answered) {
      nextQuestion();
      return;
    }
    const isCorrect = checkTypedWordAnswer(typed, current.word);
    setAnswered(true);
    setResults((prev) => [
      ...prev,
      {
        word: current.word,
        correct: isCorrect,
        userAnswer: typed.trim() || '(bỏ trống)',
      },
    ]);
  };

  const nextQuestion = () => {
    setIndex((value) => value + 1);
    setSelectedId(null);
    setTyped('');
    setAnswered(false);
  };

  return (
    <article className="card quiz-card">
      <header className="quiz-active-head">
        <div className="reading-meta-row">
          <span className="pill pill-brand">{current.word.cefr}</span>
          <span className="reading-counter">
            Câu {index + 1} / {questions.length}
          </span>
          <span className="reading-counter">
            Đúng {results.filter((item) => item.correct).length}
          </span>
        </div>
        <button type="button" className="outline-button" onClick={exitQuiz}>
          Thoát
        </button>
      </header>

      <div className="quiz-prompt">
        <span className="eyebrow">
          {mode === 'en-to-vi' ? 'CHỌN NGHĨA TIẾNG VIỆT ĐÚNG' : mode === 'vi-to-en' ? 'CHỌN TỪ TIẾNG ANH ĐÚNG' : 'GÕ LẠI TỪ TIẾNG ANH'}
        </span>
        <div className="quiz-prompt-row">
          <p className="quiz-prompt-text">
            {mode === 'en-to-vi' ? formatLemma(current.word.lemma) : current.word.vi}
          </p>
          {mode === 'en-to-vi' && (
            <button
              type="button"
              className="outline-button"
              onClick={() => speakWord(current.word, 'en-US')}
              aria-label="Nghe phát âm"
            >
              🔊
            </button>
          )}
        </div>
      </div>

      {mode === 'type-en' ? (
        <form className="quiz-type-form" onSubmit={submitTyped}>
          <input
            type="text"
            aria-label="Gõ từ tiếng Anh"
            placeholder="Nhập từ tiếng Anh tương ứng…"
            value={typed}
            disabled={answered}
            onChange={(event) => setTyped(event.target.value)}
            autoFocus
          />
          {!answered && (
            <button type="submit" className="solid-button quiz-start-btn">
              Kiểm tra
            </button>
          )}
        </form>
      ) : (
        <div className="quiz-options" role="group" aria-label="Các đáp án">
          {current.options.map((option) => {
            const isTarget = option.id === current.word.id;
            const isPicked = option.id === selectedId;
            const stateClass = answered
              ? isTarget
                ? 'is-correct'
                : isPicked
                  ? 'is-wrong'
                  : ''
              : '';
            return (
              <button
                key={option.id}
                type="button"
                className={`quiz-option ${stateClass}`}
                disabled={answered}
                onClick={() => chooseOption(option)}
              >
                {mode === 'en-to-vi' ? option.vi : formatLemma(option.lemma)}
              </button>
            );
          })}
        </div>
      )}

      {answered && lastResult && (
        <div className={`quiz-feedback ${lastResult.correct ? 'is-correct' : 'is-wrong'}`} role="status">
          <div className="quiz-feedback-head">
            <b>{lastResult.correct ? 'Chính xác!' : `Chưa đúng — đáp án là: ${formatLemma(current.word.lemma)}`}</b>
            <button type="button" className="outline-button" onClick={() => speakWord(current.word, 'en-US')}>
              🔊 Nghe
            </button>
          </div>
          <p className="quiz-feedback-meaning">{current.word.vi}</p>
          {current.word.example && current.word.example !== 'Nội dung học đang được bổ sung.' && (
            <p className="quiz-feedback-example">{current.word.example}</p>
          )}
        </div>
      )}

      {answered && (
        <div className="quiz-actions">
          <button type="button" className="solid-button quiz-start-btn" onClick={nextQuestion}>
            {index + 1 >= questions.length ? 'Xem kết quả →' : 'Câu tiếp →'}
          </button>
          <button type="button" className="outline-button" onClick={() => onOpenWord(current.word)}>
            Xem thẻ từ
          </button>
        </div>
      )}
    </article>
  );
}
