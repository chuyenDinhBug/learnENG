import { describe, expect, it } from 'vitest';
import { clampMask, clampVideoSize, DEFAULT_VIDEO_SIZE, loadVideoSize, MAX_VIDEO_SIZE, MIN_VIDEO_SIZE, DEFAULT_MASK, loadMask, MAX_MASK_OPACITY, MIN_MASK_OPACITY, MIN_MASK_SIZE, moveMask, resizeMask } from '../../src/features/dictation/maskGeometry';

const store = (value: string | null) => ({ getItem: () => value });

describe('subtitleMask', () => {
  it('keeps the mask inside the video when moving', () => {
    const rect = { x: 5, y: 78, w: 90, h: 18 };
    expect(moveMask(rect, 50, 50)).toEqual({ x: 10, y: 82, w: 90, h: 18 });
    expect(moveMask(rect, -50, -200)).toEqual({ x: 0, y: 0, w: 90, h: 18 });
  });

  it('resizes within bounds and never below the minimum', () => {
    const rect = { x: 20, y: 70, w: 40, h: 20 };
    expect(resizeMask(rect, 100, 100)).toEqual({ x: 20, y: 70, w: 80, h: 30 });
    expect(resizeMask(rect, -100, -100)).toEqual({ x: 20, y: 70, w: MIN_MASK_SIZE, h: MIN_MASK_SIZE });
  });

  it('clamps oversized rectangles', () => {
    expect(clampMask({ x: 90, y: 90, w: 200, h: 3 })).toEqual({ x: 0, y: 90, w: 100, h: MIN_MASK_SIZE });
  });

  it('loads saved state, falling back to defaults on bad data', () => {
    expect(loadMask(store(JSON.stringify({ enabled: true, x: 10, y: 60, w: 50, h: 20 })))).toEqual({ enabled: true, x: 10, y: 60, w: 50, h: 20, opacity: DEFAULT_MASK.opacity });
    expect(loadMask(store(JSON.stringify({ enabled: true, x: 10, y: 60, w: 50, h: 20, opacity: -0.5 }))).opacity).toBe(MIN_MASK_OPACITY);
    expect(loadMask(store('{"x":"a"}'))).toEqual(DEFAULT_MASK);
    expect(loadMask(store('not json'))).toEqual(DEFAULT_MASK);
    expect(loadMask(store(JSON.stringify({ enabled: true, x: 10, y: 60, w: 50, h: 20, opacity: 0.94 }))).opacity).toBe(MAX_MASK_OPACITY);
    expect(loadMask(store(null))).toEqual(DEFAULT_MASK);
  });
});

describe('video size', () => {
  it('clamps and loads the saved size', () => {
    expect(clampVideoSize(10)).toBe(MIN_VIDEO_SIZE);
    expect(clampVideoSize(300)).toBe(MAX_VIDEO_SIZE);
    expect(clampVideoSize(Number.NaN)).toBe(DEFAULT_VIDEO_SIZE);
    expect(loadVideoSize({ getItem: () => '65' })).toBe(65);
    expect(loadVideoSize({ getItem: () => 'abc' })).toBe(DEFAULT_VIDEO_SIZE);
    expect(loadVideoSize({ getItem: () => null })).toBe(DEFAULT_VIDEO_SIZE);
  });
});
