import { describe, expect, it } from 'vitest';
import { advanceSession, createReviewSession, skipSessionCard } from '../../src/domain/reviewSession';

describe('review session', () => {
  it('requeues Again but completes other ratings', () => {
    const session = createReviewSession(['a', 'b'], 'review', 100);

    expect(advanceSession(session, 'a', 'again').queue).toEqual(['b', 'a']);
    expect(advanceSession(session, 'a', 'hard')).toMatchObject({ queue: ['b'], completed: 1, again: 0 });
  });

  it('skips a card without counting it as reviewed', () => {
    const session = createReviewSession(['a', 'b'], 'learn', 100);

    expect(skipSessionCard(session, 'a')).toMatchObject({ queue: ['b'], completed: 0, skipped: 1 });
  });

  it('reports progress from completed ratings instead of opened cards', () => {
    const session = advanceSession(createReviewSession(['a', 'b', 'c'], 'learn', 100), 'a', 'good');

    expect(session).toMatchObject({ total: 3, completed: 1, remaining: 2 });
  });
});
