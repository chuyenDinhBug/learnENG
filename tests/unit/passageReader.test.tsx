import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  READING_PASSAGES,
  buildWordLookup,
  filterPassagesByLevel,
  lookupWordToken,
  tokenizePassage,
} from '../../src/domain/readingPassages';
import { PassageReader } from '../../src/features/reading/PassageReader';
import type { Word } from '../../src/repositories/db';

const sampleWords: Word[] = [
  {
    id: 'w-snowball',
    lemma: 'snowball',
    cefr: 'A2',
    pos: 'noun',
    vi: 'quả cầu tuyết',
    uk: '',
    us: '',
    example: 'We had a snowball fight.',
    exampleVi: 'Chúng tôi đã ném tuyết.',
  },
  {
    id: 'w-friend',
    lemma: 'friend',
    cefr: 'A1',
    pos: 'noun',
    vi: 'người bạn',
    uk: '',
    us: '',
    example: 'She is my friend.',
    exampleVi: 'Cô ấy là bạn tôi.',
  },
  {
    id: 'w-morning',
    lemma: 'morning¹',
    cefr: 'A1',
    pos: 'noun',
    vi: 'buổi sáng',
    uk: '',
    us: '',
    example: 'Good morning.',
    exampleVi: 'Chào buổi sáng.',
  },
];

describe('readingPassages helpers', () => {
  it('filters passages by CEFR level', () => {
    expect(filterPassagesByLevel(READING_PASSAGES, 'All')).toHaveLength(READING_PASSAGES.length);
    expect(filterPassagesByLevel(READING_PASSAGES, 'A2').every((p) => p.level === 'A2')).toBe(true);
    expect(filterPassagesByLevel(READING_PASSAGES, 'B2').every((p) => p.level === 'B2')).toBe(true);
    expect(filterPassagesByLevel(READING_PASSAGES, 'C1')).toHaveLength(2);
    expect(filterPassagesByLevel(READING_PASSAGES, 'C2')).toHaveLength(2);
  });

  it('tokenizes text preserving punctuation and resolves exact/inflected lemmas', () => {
    const tokens = tokenizePassage('Friends, good morning!');
    expect(tokens.filter((t) => t.isWord).map((t) => t.value)).toEqual(['Friends', 'good', 'morning']);

    const lookup = buildWordLookup(sampleWords);
    expect(lookupWordToken('Friends', lookup)?.id).toBe('w-friend');
    expect(lookupWordToken('morning', lookup)?.id).toBe('w-morning');
    expect(lookupWordToken('nonexistentword', lookup)).toBeUndefined();
  });
});

describe('PassageReader', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('switches directions, toggles translation/answer, filters level, and opens clicked words', () => {
    const onOpenWord = vi.fn();
    render(<PassageReader words={sampleWords} onOpenWord={onOpenWord} mode="passages" />);

    expect(screen.getByRole('heading', { name: 'A Simple Morning' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Bản dịch tiếng Việt' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hiện bản dịch tiếng Việt' }));
    expect(screen.getByRole('region', { name: 'Bản dịch tiếng Việt' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'A2' }));
    expect(screen.getByRole('heading', { name: 'A Winter Morning in the Park' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Bản dịch tiếng Việt' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'snowball' }));
    expect(onOpenWord).toHaveBeenCalledWith(sampleWords[0]);

    fireEvent.click(screen.getByRole('button', { name: 'Dịch Việt → Anh' }));
    expect(screen.getByRole('heading', { name: 'Một buổi sáng mùa đông trong công viên' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Đáp án tiếng Anh' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hiện đáp án tiếng Anh' }));
    expect(screen.getByRole('region', { name: 'Đáp án tiếng Anh' })).toBeInTheDocument();
  });

  it('renders pasted custom paragraphs with clickable vocabulary words', () => {
    const onOpenWord = vi.fn();
    render(<PassageReader words={sampleWords} onOpenWord={onOpenWord} mode="custom" />);

    fireEvent.change(screen.getByLabelText('Dán đoạn văn tiếng Anh'), {
      target: { value: 'Every morning my friends love a snowball game.' },
    });

    expect(screen.getByText('8 từ')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'friends' }));
    expect(onOpenWord).toHaveBeenCalledWith(sampleWords[1]);
  });
});
