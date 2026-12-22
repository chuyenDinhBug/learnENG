/** Speeds offered for sentence playback. YouTube's iframe accepts these rates for every video. */
export const PLAYBACK_SPEEDS = [0.5, 0.75, 1, 1.25] as const;
export const DEFAULT_PLAYBACK_SPEED = 1;
const STORAGE_KEY = 'vocab-study.dictation.speed';

export const speedLabel = (speed: number) => `${speed}×`;

export function loadPlaybackSpeed(): number {
  try {
    const stored = Number(window.localStorage.getItem(STORAGE_KEY));
    return (PLAYBACK_SPEEDS as readonly number[]).includes(stored) ? stored : DEFAULT_PLAYBACK_SPEED;
  } catch {
    return DEFAULT_PLAYBACK_SPEED;
  }
}

export function savePlaybackSpeed(speed: number): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, String(speed));
  } catch {
    /* The preference is optional; playback still works without it. */
  }
}
