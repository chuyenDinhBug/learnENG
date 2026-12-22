import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PLAYBACK_SPEED,
  loadPlaybackSpeed,
  savePlaybackSpeed,
} from '../../src/features/dictation/playbackSpeed';

describe('playback speed preference', () => {
  const original = Object.getOwnPropertyDescriptor(window, 'localStorage');
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
      },
    });
  });
  afterEach(() => {
    if (original) Object.defineProperty(window, 'localStorage', original);
  });

  it('defaults to normal speed and remembers a chosen speed', () => {
    expect(loadPlaybackSpeed()).toBe(DEFAULT_PLAYBACK_SPEED);
    savePlaybackSpeed(0.75);
    expect(loadPlaybackSpeed()).toBe(0.75);
  });

  it('ignores a stored speed that is not offered', () => {
    window.localStorage.setItem('vocab-study.dictation.speed', '3');
    expect(loadPlaybackSpeed()).toBe(DEFAULT_PLAYBACK_SPEED);
  });
});
