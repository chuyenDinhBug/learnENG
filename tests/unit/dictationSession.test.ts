import { describe, expect, it } from 'vitest';
import {
  advanceDictationSegment,
  createDictationSession,
  defaultOrder,
  shuffleOrder,
} from '../../src/domain/dictationSession';

describe('dictation session', () => {
  it('does not advance a segment after an incorrect submission', () => {
    const session = createDictationSession(3);
    expect(advanceDictationSegment(session, false, false)).toEqual(session);
  });

  it('advances after a correct answer or an explicit reveal', () => {
    expect(advanceDictationSegment(createDictationSession(3), true, false).segmentIndex).toBe(1);
    expect(advanceDictationSegment(createDictationSession(3), false, true).segmentIndex).toBe(1);
  });

  it('marks the final segment complete without moving beyond the lesson', () => {
    const last = { segmentIndex: 2, totalSegments: 3, completed: 2 };
    expect(advanceDictationSegment(last, true, false)).toEqual({ ...last, completed: 3 });
  });
});

describe('defaultOrder', () => {
  it('returns identity order [0..n-1]', () => {
    expect(defaultOrder(0)).toEqual([]);
    expect(defaultOrder(1)).toEqual([0]);
    expect(defaultOrder(5)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('shuffleOrder', () => {
  it('preserves prefix up to pivot and shuffles the rest', () => {
    const order = [0, 1, 2, 3, 4, 5];
    let callCount = 0;
    const rng = () => {
      callCount += 1;
      return 0;
    };

    const result = shuffleOrder(order, 2, rng);

    expect(result.slice(0, 3)).toEqual([0, 1, 2]);
    expect(result.length).toBe(6);
    expect(new Set(result)).toEqual(new Set([0, 1, 2, 3, 4, 5]));
    expect(callCount).toBeGreaterThan(0);
  });

  it('shuffles the entire suffix when pivot is -1', () => {
    const order = [0, 1, 2, 3];
    const rng = () => 0.5;
    const result = shuffleOrder(order, -1, rng);

    expect(result.length).toBe(4);
    expect(new Set(result)).toEqual(new Set([0, 1, 2, 3]));
  });

  it('returns identity prefix + empty suffix when pivot is last index', () => {
    const order = [0, 1, 2];
    const result = shuffleOrder(order, 2, () => 0.5);
    expect(result).toEqual([0, 1, 2]);
  });
});
