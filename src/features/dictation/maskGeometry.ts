export type MaskRect = { x: number; y: number; w: number; h: number };
export type MaskState = MaskRect & { enabled: boolean; opacity: number };

// All values are percentages of the video box so the mask scales with the player.
export const MIN_MASK_OPACITY = 0;
export const MAX_MASK_OPACITY = 0.4;
export const DEFAULT_MASK: MaskState = { enabled: false, x: 15, y: 88, w: 70, h: 10, opacity: 0.1 };
export const MIN_MASK_SIZE = 8;
// v2: earlier builds persisted a near-opaque opacity (0.94) that would override the new default.
const MASK_KEY = 'vocab-study:dictation-mask:v2';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function clampMask(rect: MaskRect): MaskRect {
  const w = clamp(rect.w, MIN_MASK_SIZE, 100);
  const h = clamp(rect.h, MIN_MASK_SIZE, 100);
  return { w, h, x: clamp(rect.x, 0, 100 - w), y: clamp(rect.y, 0, 100 - h) };
}

export function moveMask(rect: MaskRect, dxPct: number, dyPct: number): MaskRect {
  return clampMask({ ...rect, x: rect.x + dxPct, y: rect.y + dyPct });
}

export function resizeMask(rect: MaskRect, dwPct: number, dhPct: number): MaskRect {
  const w = clamp(rect.w + dwPct, MIN_MASK_SIZE, 100 - rect.x);
  const h = clamp(rect.h + dhPct, MIN_MASK_SIZE, 100 - rect.y);
  return { ...rect, w, h };
}

export function loadMask(storage: Pick<Storage, 'getItem'> = window.localStorage): MaskState {
  try {
    const raw = JSON.parse(storage.getItem(MASK_KEY) ?? 'null') as Partial<MaskState> | null;
    if (!raw) return DEFAULT_MASK;
    const numbers = [raw.x, raw.y, raw.w, raw.h];
    if (!numbers.every((n) => typeof n === 'number' && Number.isFinite(n))) return DEFAULT_MASK;
    const opacity = typeof raw.opacity === 'number' && Number.isFinite(raw.opacity) ? clamp(raw.opacity, MIN_MASK_OPACITY, MAX_MASK_OPACITY) : DEFAULT_MASK.opacity;
    return { enabled: raw.enabled === true, opacity, ...clampMask(raw as MaskRect) };
  } catch {
    return DEFAULT_MASK;
  }
}

export function saveMask(state: MaskState, storage: Pick<Storage, 'setItem'> = window.localStorage): void {
  try { storage.setItem(MASK_KEY, JSON.stringify(state)); } catch { /* optional */ }
}

// Player width as a percentage of its card; height follows the 16:9 ratio.
export const MIN_VIDEO_SIZE = 40;
export const MAX_VIDEO_SIZE = 100;
export const DEFAULT_VIDEO_SIZE = 90;
const VIDEO_SIZE_KEY = 'vocab-study:dictation-video-size';

export function clampVideoSize(value: number): number {
  return Number.isFinite(value) ? clamp(Math.round(value), MIN_VIDEO_SIZE, MAX_VIDEO_SIZE) : DEFAULT_VIDEO_SIZE;
}

export function loadVideoSize(storage: Pick<Storage, 'getItem'> = window.localStorage): number {
  try {
    const raw = storage.getItem(VIDEO_SIZE_KEY);
    return raw === null ? DEFAULT_VIDEO_SIZE : clampVideoSize(Number(raw));
  } catch {
    return DEFAULT_VIDEO_SIZE;
  }
}

export function saveVideoSize(value: number, storage: Pick<Storage, 'setItem'> = window.localStorage): void {
  try { storage.setItem(VIDEO_SIZE_KEY, String(clampVideoSize(value))); } catch { /* optional */ }
}
