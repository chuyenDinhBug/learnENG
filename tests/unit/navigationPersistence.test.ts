import { describe, expect, it } from 'vitest';
import {
  loadActiveDictationLesson,
  loadCurrentScreen,
  saveActiveDictationLesson,
  saveCurrentScreen,
} from '../../src/domain/navigationPersistence';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

describe('navigation persistence', () => {
  it('restores the current main screen after reload', () => {
    const storage = memoryStorage();
    saveCurrentScreen('listening', storage);
    expect(loadCurrentScreen(storage)).toBe('listening');
    saveCurrentScreen('speaking', storage);
    expect(loadCurrentScreen(storage)).toBe('speaking');
  });

  it('falls back safely when a stored screen is invalid', () => {
    const storage = memoryStorage();
    storage.setItem('vocab-study:current-screen', 'unknown');
    expect(loadCurrentScreen(storage)).toBe('catalogue');
  });

  it('restores and clears an active dictation lesson', () => {
    const storage = memoryStorage();
    const lesson = {
      id: 'saved-lesson',
      source: 'youtube' as const,
      title: 'Saved lesson',
      level: 'A2',
      youtubeId: 'video-id',
      segments: [{ id: 'one', startSeconds: 1, endSeconds: 3, text: 'Hello there.' }],
    };
    saveActiveDictationLesson(lesson, storage);
    expect(loadActiveDictationLesson(storage)).toEqual(lesson);
    saveActiveDictationLesson(null, storage);
    expect(loadActiveDictationLesson(storage)).toBeNull();
  });

  it('cleans stored lesson text and drops non-speech markers when restoring', () => {
    const storage = memoryStorage();
    saveActiveDictationLesson({
      id: 'dirty-lesson',
      source: 'youtube-import',
      title: 'Dirty lesson',
      level: 'B1',
      youtubeId: 'video-id',
      segments: [
        { id: 'one', startSeconds: 0, endSeconds: 3, text: '[Music] Good &gt; morning.' },
        { id: 'two', startSeconds: 3, endSeconds: 6, text: '[Applause]' },
      ],
    }, storage);
    expect(loadActiveDictationLesson(storage)).toEqual({
      id: 'dirty-lesson',
      source: 'youtube-import',
      title: 'Dirty lesson',
      level: 'B1',
      youtubeId: 'video-id',
      segments: [{ id: 'one', startSeconds: 0, endSeconds: 3, text: 'Good morning.' }],
    });
  });
});
