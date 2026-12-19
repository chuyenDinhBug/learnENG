import { posKey, posLabels, type WordGloss } from './wordGloss';

export type CambridgeEntry = {
  word: string;
  found: boolean;
  lemma?: string;
  pos?: string;
  ipa?: string;
  vi?: string;
  en?: string;
};

const STORAGE_KEY = 'vocab-study:cambridge-lookups';

type Store = Record<string, CambridgeEntry>;

export function loadCambridgeLookups(storage: Pick<Storage, 'getItem'> = window.localStorage): Store {
  try {
    const parsed = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

export function saveCambridgeLookup(entry: CambridgeEntry, storage: Pick<Storage, 'getItem' | 'setItem'> = window.localStorage): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ ...loadCambridgeLookups(storage), [entry.word]: entry }));
  } catch { /* A full storage only means the word is looked up again next time. */ }
}

/** The answer-card chip for a looked-up word, or undefined when Cambridge had nothing for it. */
export function cambridgeToGloss(entry: CambridgeEntry | undefined): WordGloss | undefined {
  if (!entry?.found) return undefined;
  const pos = posLabels(entry.pos);
  // Cambridge gives bare IPA; the library's chips show it between slashes.
  const ipa = entry.ipa ? (/^\/.*\/$/.test(entry.ipa) ? entry.ipa : `/${entry.ipa}/`) : '';
  const gloss: WordGloss = { pos, posKey: posKey(pos[0]), ipa, vi: entry.vi ?? '', lemma: entry.lemma ?? '' };
  return gloss.pos.length || gloss.ipa || gloss.vi ? gloss : undefined;
}

/**
 * Combines the library chip with what Cambridge said about this exact word form. Cambridge is read for the word as it
 * appears ("smiling" -> verb of "smile"), so its part of speech wins, while a meaning the library already has is kept.
 */
export function mergeCambridgeGloss(base: WordGloss | undefined, entry: CambridgeEntry | undefined): WordGloss | undefined {
  const fromCambridge = cambridgeToGloss(entry);
  if (!base || !fromCambridge) return base ?? fromCambridge;
  const pos = fromCambridge.pos.length ? fromCambridge.pos : base.pos;
  return {
    pos,
    posKey: posKey(pos[0]),
    ipa: base.ipa || fromCambridge.ipa,
    vi: base.vi || fromCambridge.vi,
    lemma: base.lemma || fromCambridge.lemma,
  };
}

type ErrorBody = { error?: { message?: unknown } };

export async function lookupCambridge(word: string, signal?: AbortSignal): Promise<CambridgeEntry> {
  let response: Response;
  try {
    response = await fetch('/api/cambridge-lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ word }),
      signal,
    });
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === 'AbortError') throw reason;
    throw new Error('Không kết nối được máy chủ dev. Tra Cambridge chỉ chạy khi mở app bằng npm run dev.');
  }
  const body = (await response.json().catch(() => ({}))) as ErrorBody & Partial<CambridgeEntry>;
  if (!response.ok) throw new Error(typeof body.error?.message === 'string' ? body.error.message : 'Không tra được từ trên Cambridge.');
  return body as CambridgeEntry;
}
