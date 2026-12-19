import { describe, expect, it } from 'vitest';
import { reviewStatus } from '../../src/domain/reviewProgress';

describe('reviewStatus', () => {
  it('keeps an unreviewed queued word in the new group', () => {
    expect(reviewStatus({ dueAt: 0, reps: 0, lapses: 0, intervalDays: 0 }, 1_000)).toBe('new');
  });

  it('marks a rated card due when it is within the review window', () => {
    expect(reviewStatus({ dueAt: 1_000, reps: 1, lapses: 0, intervalDays: 0 }, 1_000)).toBe('due');
  });

  it('keeps a hard card scheduled until its exact due time', () => {
    expect(reviewStatus({ dueAt: 1_000 + 6 * 60_000, reps: 1, lapses: 0, intervalDays: 0 }, 1_000)).toBe('scheduled');
  });
});

describe('reviewStatus learning state', () => {
  it('reports a card still in FSRS learning steps as learning', () => {
    const fsrs = { dueAt: 600_000, stability: 1, difficulty: 5, elapsedDays: 0, scheduledDays: 0, learningSteps: 1, state: 1 as const };
    expect(reviewStatus({ dueAt: 600_000, reps: 1, lapses: 0, intervalDays: 0, fsrs }, 1_000)).toBe('learning');
  });

  it('reports a graduated card as scheduled', () => {
    const fsrs = { dueAt: 86_400_000, stability: 3, difficulty: 5, elapsedDays: 0, scheduledDays: 1, learningSteps: 0, state: 2 as const };
    expect(reviewStatus({ dueAt: 86_400_000, reps: 2, lapses: 0, intervalDays: 1, fsrs }, 1_000)).toBe('scheduled');
  });
});
