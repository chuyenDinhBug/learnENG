import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  evaluateSpeakingAttempt,
  type SpeechRecognitionResultEventLike,
} from '../../src/domain/speakingEvaluation';
import { SpeakingPractice } from '../../src/features/speaking/SpeakingPractice';
import type { Word } from '../../src/repositories/db';

const sampleWords: Word[] = [
  {
    id: 'w-need',
    lemma: 'need',
    cefr: 'A1',
    pos: 'verb',
    vi: 'cần',
    uk: '',
    us: '',
    example: 'I need absolute silence.',
    exampleVi: 'Tôi cần sự im lặng tuyệt đối.',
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

describe('evaluateSpeakingAttempt', () => {
  it('computes accuracy and word diff cells', () => {
    const perfect = evaluateSpeakingAttempt('I need absolute silence', 'I need absolute silence.');
    expect(perfect.accuracy).toBe(100);
    expect(perfect.correctCount).toBe(4);
    expect(perfect.expectedCount).toBe(4);

    const partial = evaluateSpeakingAttempt('I need quiet silence', 'I need absolute silence.');
    expect(partial.accuracy).toBe(75);
    expect(partial.correctCount).toBe(3);
    expect(partial.expectedCount).toBe(4);
    expect(partial.cells.find((cell) => cell.kind === 'correction')).toMatchObject({
      typed: 'quiet',
      value: 'absolute',
    });
  });
});

describe('SpeakingPractice', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    Reflect.deleteProperty(window, 'SpeechRecognition');
    Reflect.deleteProperty(window, 'webkitSpeechRecognition');
  });

  it('shows a helpful notice when SpeechRecognition is unavailable and switches modes', () => {
    render(<SpeakingPractice words={sampleWords} onOpenWord={vi.fn()} />);

    expect(screen.getByText(/không hỗ trợ nhận diện giọng nói tự động/)).toBeInTheDocument();
    expect(screen.getByText('I need absolute silence.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Nói từ câu tiếng Việt' }));
    expect(screen.queryByText('I need absolute silence.')).not.toBeInTheDocument();
    expect(screen.getByText('Tôi cần sự im lặng tuyệt đối.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hiện câu mẫu' }));
    expect(screen.getByText('I need absolute silence.')).toBeInTheDocument();
  });

  it('recognizes speech, evaluates accuracy, and resets on next sentence', async () => {
    const instances: Array<{
      onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
      onend: (() => void) | null;
      start: ReturnType<typeof vi.fn>;
      stop: ReturnType<typeof vi.fn>;
      abort: ReturnType<typeof vi.fn>;
    }> = [];

    class MockSpeechRecognition {
      lang = 'en-US';
      continuous = false;
      interimResults = false;
      onresult: ((event: SpeechRecognitionResultEventLike) => void) | null = null;
      onerror = null;
      onend: (() => void) | null = null;
      start = vi.fn();
      stop = vi.fn(() => {
        this.onend?.();
      });
      abort = vi.fn();
      constructor() {
        instances.push(this);
      }
    }

    Object.defineProperty(window, 'SpeechRecognition', {
      configurable: true,
      writable: true,
      value: MockSpeechRecognition,
    });

    render(<SpeakingPractice words={sampleWords} onOpenWord={vi.fn()} />);
    expect(screen.queryByText(/không hỗ trợ nhận diện giọng nói tự động/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu nói/ }));
    expect(instances).toHaveLength(1);
    expect(instances[0].start).toHaveBeenCalledTimes(1);

    act(() => {
      instances[0].onresult?.({
        results: Object.assign(
          [{ isFinal: true, length: 1, 0: { transcript: 'I need quiet silence' } }],
          { length: 1 },
        ),
      });
    });

    fireEvent.click(screen.getByRole('button', { name: /Dừng & Chấm điểm/ }));
    await waitFor(() => expect(screen.getByText('75% · 3/4 từ khớp')).toBeInTheDocument());
    expect(screen.getByText('quiet')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Câu tiếp →' }));
    expect(screen.getByText('We had a snowball fight.')).toBeInTheDocument();
    expect(screen.queryByText('75% · 3/4 từ khớp')).not.toBeInTheDocument();
  });
});
