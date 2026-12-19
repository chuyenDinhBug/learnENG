import type { CardState } from './scheduler';

export type ReviewStatus = 'new' | 'learning' | 'due' | 'scheduled';

// ts-fsrs State: 0 New, 1 Learning, 2 Review, 3 Relearning.
const LEARNING_STATES = new Set([1, 3]);

export function reviewStatus(review: CardState | undefined, now = Date.now()): ReviewStatus {
  if (!review || review.reps === 0) return 'new';
  if (review.dueAt <= now) return 'due';
  return review.fsrs && LEARNING_STATES.has(review.fsrs.state) ? 'learning' : 'scheduled';
}
