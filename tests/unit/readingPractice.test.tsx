import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { collectReadingSentences, filterReadingSentences, pickRandomIndex } from '../../src/domain/readingSentences';
import { ReadingPractice } from '../../src/features/reading/ReadingPractice';
import type { Word } from '../../src/repositories/db';

const sampleWords: Word[] = [
  {
    id: 'w-abandon',
    lemma: 'abandon',
    cefr: 'B2',
    pos: 'verb',
    vi: 'từ bỏ',
    uk: '',
    us: '',
    example: 'Nội dung học đang được bổ sung.',
    exampleVi: '',
    examples: [
      {
        en: 'We abandoned our picnic plans because of the rain.',
        vi: 'Chúng tôi đã từ bỏ kế hoạch đi dã ngoại vì trời mưa.',
      },
      {
        en: 'We abandoned our picnic plans because of the rain.',
        vi: 'Chúng tôi đã từ bỏ kế hoạch đi dã ngoại vì trời mưa.',
      },
    ],
  },
  {
    id: 'w-snowball',
    lemma: 'snowball',
    cefr: 'A2',
    pos: 'noun',
    vi: 'quả cầu tuyết',
    uk: '',
    us: '',
    example: 'We had a snowball fight.',
    exampleVi: 'Chúng tôi đã ném tuyết ở công viên.',
  },
];

describe('readingSentences', () => {
  it('collects unique bilingual pairs and skips placeholder examples', () => {
    const result = collectReadingSentences(sampleWords);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      lemma: 'abandon',
      cefr: 'B2',
      vi: 'Chúng tôi đã từ bỏ kế hoạch đi dã ngoại vì trời mưa.',
      en: 'We abandoned our picnic plans because of the rain.',
    });
    expect(result[1]).toMatchObject({
      lemma: 'snowball',
      cefr: 'A2',
      vi: 'Chúng tôi đã ném tuyết ở công viên.',
      en: 'We had a snowball fight.',
    });
  });

  it('filters by CEFR level and picks a different random index', () => {
    const all = collectReadingSentences(sampleWords);
    expect(filterReadingSentences(all, 'All')).toHaveLength(2);
    expect(filterReadingSentences(all, 'A2')).toHaveLength(1);
    expect(filterReadingSentences(all, 'A1')).toHaveLength(0);
    expect(pickRandomIndex(2, 0, () => 0)).toBe(1);
    expect(pickRandomIndex(2, 1, () => 0)).toBe(0);
  });
});

describe('ReadingPractice', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('reveals and hides the English answer, switches sentences, and resets reveal state', () => {
    const onOpenWord = vi.fn();
    render(<ReadingPractice words={sampleWords} onOpenWord={onOpenWord} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Dịch từng câu' }));

    expect(screen.getByText('Chúng tôi đã từ bỏ kế hoạch đi dã ngoại vì trời mưa.')).toBeInTheDocument();
    expect(screen.queryByText('We abandoned our picnic plans because of the rain.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hiện đáp án' }));
    expect(screen.getByText('We abandoned our picnic plans because of the rain.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ẩn đáp án' }));
    expect(screen.queryByText('We abandoned our picnic plans because of the rain.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hiện đáp án' }));
    fireEvent.click(screen.getByRole('button', { name: 'Câu tiếp →' }));
    expect(screen.getByText('Chúng tôi đã ném tuyết ở công viên.')).toBeInTheDocument();
    expect(screen.queryByText('We had a snowball fight.')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hiện đáp án' }));
    expect(screen.getByText('We had a snowball fight.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Từ gợi ý: snowball/ }));
    expect(onOpenWord).toHaveBeenCalledWith(sampleWords[1]);
  });

  it('filters sentences by CEFR level and handles empty level state', () => {
    render(<ReadingPractice words={sampleWords} onOpenWord={vi.fn()} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Dịch từng câu' }));

    fireEvent.click(screen.getByRole('button', { name: 'A2' }));
    expect(screen.getByText('Câu 1 / 1')).toBeInTheDocument();
    expect(screen.getByText('Chúng tôi đã ném tuyết ở công viên.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'A1' }));
    expect(screen.getByText('Chưa có cặp câu Việt – Anh phù hợp với bộ lọc này.')).toBeInTheDocument();
  });
});
