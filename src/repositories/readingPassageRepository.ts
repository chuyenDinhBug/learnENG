import type { ReadingPassage } from '../domain/readingPassages';

const STORAGE_KEY = 'vocab-study:saved-passages';

const getStorage = (storage?: Pick<Storage, 'getItem' | 'setItem'>): Pick<Storage, 'getItem' | 'setItem'> | undefined => {
  if (storage) return storage;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

function isValidPassage(item: unknown): item is ReadingPassage {
  if (!item || typeof item !== 'object') return false;
  const candidate = item as Partial<ReadingPassage>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.title === 'string' &&
    typeof candidate.en === 'string' &&
    Boolean(candidate.id && candidate.title && candidate.en)
  );
}

export function loadSavedPassages(storage?: Pick<Storage, 'getItem' | 'setItem'>): ReadingPassage[] {
  const target = getStorage(storage);
  if (!target) return [];
  try {
    const raw = target.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter(isValidPassage) : [];
  } catch {
    return [];
  }
}

export function saveSavedPassages(
  passages: ReadingPassage[],
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): void {
  const target = getStorage(storage);
  if (!target) return;
  try {
    target.setItem(STORAGE_KEY, JSON.stringify(passages));
  } catch {
    /* Optional browser persistence. */
  }
}

export function upsertSavedPassage(
  passage: ReadingPassage,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): ReadingPassage[] {
  const current = loadSavedPassages(storage);
  const next = [passage, ...current.filter((item) => item.id !== passage.id)];
  saveSavedPassages(next, storage);
  return next;
}

export function deleteSavedPassage(
  passageId: string,
  storage?: Pick<Storage, 'getItem' | 'setItem'>,
): ReadingPassage[] {
  const next = loadSavedPassages(storage).filter((item) => item.id !== passageId);
  saveSavedPassages(next, storage);
  return next;
}
