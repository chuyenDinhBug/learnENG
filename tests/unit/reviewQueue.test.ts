import { describe, expect, it } from 'vitest';
import { queueAfterRating } from '../../src/domain/reviewQueue';

describe('queueAfterRating', () => {
  it('puts Again cards back at the end of the current session', () => {
    expect(queueAfterRating(['a', 'b', 'c'], 'a', 'again')).toEqual(['b', 'c', 'a']);
  });

  it('does not requeue Hard cards in the current session', () => {
    expect(queueAfterRating(['a', 'b', 'c'], 'a', 'hard')).toEqual(['b', 'c']);
  });
});
