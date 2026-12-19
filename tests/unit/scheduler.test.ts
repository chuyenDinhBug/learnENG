import { describe, expect, it } from 'vitest';
import { isReviewAvailable, schedule } from '../../src/domain/scheduler';

describe('scheduler', () => {
  it('stores an FSRS memory state after a review', () => {
    const next = schedule({ dueAt: 0, reps: 0, lapses: 0, intervalDays: 0 }, 'good', 1_000);

    expect(next.reps).toBe(1);
    expect(next.dueAt).toBeGreaterThan(1_000);
    expect(next.fsrs).toMatchObject({ state: expect.any(Number), stability: expect.any(Number), difficulty: expect.any(Number) });
  });

  it('makes cards due within the review window available without changing their due time', () => {
    const card = { dueAt: 1_000 + 12 * 60_000, reps: 1, lapses: 0, intervalDays: 1 };

    expect(isReviewAvailable(card, 1_000)).toBe(true);
    expect(isReviewAvailable(card, 1_000, 10)).toBe(false);
  });
});

import { formatInterval, previewIntervals } from '../../src/domain/scheduler';

describe('previewIntervals', () => {
  it('previews short learning steps for a new card', () => {
    const intervals = previewIntervals(undefined, 1_000);
    expect(intervals.again).toBeLessThanOrEqual(intervals.hard);
    expect(intervals.good).toBeLessThan(60 * 60_000);
    expect(intervals.easy).toBeGreaterThan(intervals.good);
  });
  it('formats durations in Vietnamese units', () => {
    expect(formatInterval(30_000)).toBe('1 phút');
    expect(formatInterval(10 * 60_000)).toBe('10 phút');
    expect(formatInterval(3 * 86_400_000)).toBe('3 ngày');
  });
});
