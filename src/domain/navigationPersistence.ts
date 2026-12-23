import { sanitizeLessonText, type DictationLesson } from './dictation';

export type StudyScreen = 'home' | 'catalogue' | 'reading' | 'speaking' | 'listening' | 'settings';

const SCREEN_KEY = 'vocab-study:current-screen';
const DICTATION_LESSON_KEY = 'vocab-study:active-dictation-lesson';
const screens = new Set<StudyScreen>(['home', 'catalogue', 'reading', 'speaking', 'listening', 'settings']);

export function loadCurrentScreen(storage: Pick<Storage, 'getItem'> = window.localStorage): StudyScreen {
  try {
    const saved = storage.getItem(SCREEN_KEY) as StudyScreen | null;
    return saved && screens.has(saved) ? saved : 'catalogue';
  } catch {
    return 'catalogue';
  }
}

export function saveCurrentScreen(
  screen: StudyScreen,
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  try {
    storage.setItem(SCREEN_KEY, screen);
  } catch {
    /* Navigation persistence is optional when browser storage is unavailable. */
  }
}

export function loadActiveDictationLesson(
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): DictationLesson | null {
  try {
    const raw = storage.getItem(DICTATION_LESSON_KEY);
    if (!raw) return null;
    const lesson = JSON.parse(raw) as DictationLesson;
    if (
      !lesson?.id ||
      !lesson.youtubeId ||
      !Array.isArray(lesson.segments) ||
      !lesson.segments.length
    ) return null;
    return sanitizeLessonText(lesson);
  } catch {
    return null;
  }
}

export function saveActiveDictationLesson(
  lesson: DictationLesson | null,
  storage: Pick<Storage, 'setItem' | 'removeItem'> = window.localStorage,
): void {
  try {
    if (lesson) storage.setItem(DICTATION_LESSON_KEY, JSON.stringify(lesson));
    else storage.removeItem(DICTATION_LESSON_KEY);
  } catch {
    /* Active lesson persistence is optional when browser storage is unavailable. */
  }
}
