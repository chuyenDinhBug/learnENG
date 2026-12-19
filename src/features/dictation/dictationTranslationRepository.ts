import type { DictationTranslationTrack } from '../../domain/subtitleTranslation';

const keyFor = (lessonId: string) => `dictation-translation:${lessonId}`;

export function loadDictationTranslation(
  lessonId: string,
  storage: Pick<Storage, 'getItem'> = window.localStorage,
): DictationTranslationTrack | null {
  try {
    const raw = storage.getItem(keyFor(lessonId));
    if (!raw) return null;
    const track = JSON.parse(raw) as DictationTranslationTrack;
    return track?.lessonId === lessonId && Array.isArray(track.cues) ? track : null;
  } catch {
    return null;
  }
}

export function saveDictationTranslation(
  track: DictationTranslationTrack,
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  storage.setItem(keyFor(track.lessonId), JSON.stringify(track));
}
