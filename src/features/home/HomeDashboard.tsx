import { useMemo, useState } from 'react';
import { getLearnedWords } from '../../domain/learnedWordQuiz';
import { reviewStatus } from '../../domain/reviewProgress';
import type { Review, Word } from '../../repositories/db';
import { LearnedWordQuiz } from './LearnedWordQuiz';

const DAILY_GOALS = [10, 20, 30, 50] as const;
const GOAL_STORAGE_KEY = 'vocab-study:daily-goal';

function loadDailyGoal(): number {
  try {
    const raw = Number(window.localStorage.getItem(GOAL_STORAGE_KEY));
    return DAILY_GOALS.includes(raw as (typeof DAILY_GOALS)[number]) ? raw : 20;
  } catch {
    return 20;
  }
}

type Props = {
  words: Word[];
  reviews: Review[];
  streak: number;
  reviewedToday: number;
  onReviewNow: () => void;
  onPracticeAllLearned: (wordIds: string[]) => void;
  onOpenWord: (word: Word) => void;
};

export function HomeDashboard({
  words,
  reviews,
  streak,
  reviewedToday,
  onReviewNow,
  onPracticeAllLearned,
  onOpenWord,
}: Props) {
  const [dailyGoal, setDailyGoal] = useState<number>(loadDailyGoal);

  const learnedWords = useMemo(() => getLearnedWords(words, reviews), [words, reviews]);

  const dueCount = useMemo(
    () => reviews.filter((review) => reviewStatus(review) === 'due').length,
    [reviews],
  );

  const nextReview = useMemo(
    () =>
      reviews
        .filter((review) => review.reps > 0 && review.dueAt > Date.now())
        .sort((a, b) => a.dueAt - b.dueAt)[0],
    [reviews],
  );

  const progressPct = Math.min(100, Math.round((reviewedToday / dailyGoal) * 100));

  const updateGoal = (goal: number) => {
    setDailyGoal(goal);
    try {
      window.localStorage.setItem(GOAL_STORAGE_KEY, String(goal));
    } catch {
      /* optional persistence */
    }
  };

  return (
    <section className="home-dashboard">
      <div className="home-grid">
        <article className="card start-card">
          <span className="eyebrow">ÔN LẠI TỪ ĐÃ HỌC</span>
          <h2>{dueCount ? `${dueCount} từ sẵn sàng ôn` : 'Chưa có từ đến hạn ôn'}</h2>
          <p>
            {nextReview
              ? `Từ tiếp theo đến hạn lúc ${new Date(nextReview.dueAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}.`
              : learnedWords.length
                ? `Bạn đã học ${learnedWords.length} từ — có thể tự ôn lại bất cứ lúc nào.`
                : 'Học một nhóm từ mới trong Kho từ để bắt đầu lịch ôn FSRS.'}
          </p>
          <div className="home-start-actions">
            <button
              type="button"
              className="solid-button"
              onClick={onReviewNow}
              disabled={!dueCount}
            >
              Ôn ngay →
            </button>
            <button
              type="button"
              className="outline-button"
              onClick={() => onPracticeAllLearned(learnedWords.map((item) => item.id))}
              disabled={!learnedWords.length}
            >
              Ôn tự do ({learnedWords.length} từ)
            </button>
          </div>
        </article>

        <article className="card mini-card home-progress-card">
          <div className="home-progress-top">
            <span className="eyebrow">TIẾN ĐỘ HÔM NAY</span>
            <span className="home-streak-badge">🔥 {streak} ngày</span>
          </div>
          <b>
            {reviewedToday} / {dailyGoal} thẻ
          </b>
          <div className="home-bar" aria-label={`Tiến độ mục tiêu hôm nay ${progressPct}%`}>
            <span style={{ width: `${progressPct}%` }} />
          </div>
          <p>Đã học {learnedWords.length.toLocaleString('vi-VN')} từ</p>
          <div className="home-goal-picker" role="group" aria-label="Mục tiêu thẻ mỗi ngày">
            <span>Mục tiêu:</span>
            {DAILY_GOALS.map((goal) => (
              <button
                key={goal}
                type="button"
                className={dailyGoal === goal ? 'active' : ''}
                onClick={() => updateGoal(goal)}
              >
                {goal}
              </button>
            ))}
          </div>
        </article>
      </div>

      <LearnedWordQuiz
        learnedWords={learnedWords}
        allWords={words}
        onOpenWord={onOpenWord}
      />
    </section>
  );
}
