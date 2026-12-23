import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildQuizQuestions,
  checkTypedWordAnswer,
  getLearnedWords,
} from '../../src/domain/learnedWordQuiz';
import { HomeDashboard } from '../../src/features/home/HomeDashboard';
import type { Review, Word } from '../../src/repositories/db';

const sampleWords: Word[] = [
  { id: 'w1', lemma: 'apple', cefr: 'A1', pos: 'noun', vi: 'quả táo', uk: '', us: '', example: 'I eat an apple.', exampleVi: 'Tôi ăn táo.' },
  { id: 'w2', lemma: 'budget', cefr: 'B1', pos: 'noun', vi: 'ngân sách', uk: '', us: '', example: 'We have a small budget.', exampleVi: '' },
  { id: 'w3', lemma: 'contract', cefr: 'B1', pos: 'noun', vi: 'hợp đồng', uk: '', us: '', example: 'Sign the contract.', exampleVi: '' },
  { id: 'w4', lemma: 'meeting', cefr: 'A2', pos: 'noun', vi: 'cuộc họp', uk: '', us: '', example: 'The meeting starts soon.', exampleVi: '' },
];

const sampleReviews: Review[] = [
  { id: 'r1', wordId: 'w1', dueAt: 0, reps: 2, lapses: 0, intervalDays: 1 },
  { id: 'r2', wordId: 'w2', dueAt: Date.now() + 86_400_000, reps: 1, lapses: 0, intervalDays: 2 },
];

describe('learnedWordQuiz helpers', () => {
  it('filters only learned words and checks typed answers cleanly', () => {
    expect(getLearnedWords(sampleWords, sampleReviews).map((w) => w.id)).toEqual(['w1', 'w2']);
    expect(checkTypedWordAnswer(' Apple ', { lemma: 'apple¹' })).toBe(true);
    expect(checkTypedWordAnswer('apples', { lemma: 'apple' })).toBe(false);
  });

  it('builds unique 4-option multiple choice questions', () => {
    const learned = getLearnedWords(sampleWords, sampleReviews);
    const questions = buildQuizQuestions(learned, sampleWords, 2, () => 0);
    expect(questions).toHaveLength(2);
    for (const q of questions) {
      expect(q.options).toHaveLength(4);
      expect(q.options.some((o) => o.id === q.word.id)).toBe(true);
    }
  });
});

describe('HomeDashboard (review + quiz learned words)', () => {
  afterEach(() => {
    cleanup();
    window.localStorage?.clear();
  });

  it('triggers due review and free review of all learned words', () => {
    const onReviewNow = vi.fn();
    const onPracticeAllLearned = vi.fn();
    render(
      <HomeDashboard
        words={sampleWords}
        reviews={sampleReviews}
        streak={3}
        reviewedToday={4}
        onReviewNow={onReviewNow}
        onPracticeAllLearned={onPracticeAllLearned}
        onOpenWord={vi.fn()}
      />,
    );

    expect(screen.getByText('1 từ sẵn sàng ôn')).toBeInTheDocument();
    expect(screen.getByText('Đã học 2 từ')).toBeInTheDocument();
    expect(screen.getByText('4 / 20 thẻ')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ôn ngay →' }));
    expect(onReviewNow).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Ôn tự do (2 từ)' }));
    expect(onPracticeAllLearned).toHaveBeenCalledWith(['w1', 'w2']);
  });

  it('runs a typed quiz on learned words and shows the summary result', () => {
    render(
      <HomeDashboard
        words={sampleWords}
        reviews={sampleReviews}
        streak={2}
        reviewedToday={5}
        onReviewNow={vi.fn()}
        onPracticeAllLearned={vi.fn()}
        onOpenWord={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Tự gõ từ' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tất cả (2)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu kiểm tra →' }));

    expect(screen.getByText('Câu 1 / 2')).toBeInTheDocument();
    const input = screen.getByLabelText('Gõ từ tiếng Anh');
    fireEvent.change(input, { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra' }));
    expect(screen.getByText(/Chưa đúng/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Câu tiếp →' }));
    fireEvent.change(screen.getByLabelText('Gõ từ tiếng Anh'), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xem kết quả →' }));

    expect(screen.getByText('Đúng 0 / 2 câu (0%)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Kiểm tra lại 2 từ sai' })).toBeInTheDocument();
  });
});
