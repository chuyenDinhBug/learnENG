import { describe, expect, it } from 'vitest';
import { studyStreak } from '../../src/domain/studyStreak';

const day = 86_400_000;
const now = new Date(2026, 11, 19, 12).getTime();

describe('studyStreak', () => {
  it('is zero without reviews', () => {
    expect(studyStreak([], now)).toBe(0);
  });
  it('counts consecutive days ending today', () => {
    expect(studyStreak([now, now - day, now - 2 * day, now - 4 * day], now)).toBe(3);
  });
  it('keeps yesterday streak alive before studying today', () => {
    expect(studyStreak([now - day, now - 2 * day], now)).toBe(2);
  });
});
