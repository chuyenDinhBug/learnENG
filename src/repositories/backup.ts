import { db } from './db';

export type StudyBackup = {
  version: 1 | 2;
  exportedAt: string;
  words: unknown[];
  reviews: unknown[];
  reviewLogs: unknown[];
  settings: unknown[];
  decks?: unknown[];
  deckMemberships?: unknown[];
};

export async function exportBackup(): Promise<StudyBackup> {
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    words: await db.words.toArray(),
    reviews: await db.reviews.toArray(),
    reviewLogs: await db.reviewLogs.toArray(),
    settings: await db.settings.toArray(),
    decks: await db.decks.toArray(),
    deckMemberships: await db.deckMemberships.toArray(),
  };
}

export function parseBackup(raw: unknown): StudyBackup {
  const backup = raw as Partial<StudyBackup> | null;
  if (!backup || (backup.version !== 1 && backup.version !== 2)) throw new Error('File sao lưu không hợp lệ hoặc không được hỗ trợ.');
  for (const key of ['words', 'reviews', 'reviewLogs', 'settings'] as const) {
    if (!Array.isArray(backup[key])) throw new Error(`File sao lưu thiếu mục "${key}".`);
  }
  return backup as StudyBackup;
}

export async function importBackup(input: StudyBackup) {
  const backup = parseBackup(input);
  const tables = [db.words, db.reviews, db.reviewLogs, db.settings, db.decks, db.deckMemberships];
  await db.transaction('rw', tables, async () => {
    await Promise.all(tables.map((table) => table.clear()));
    await db.words.bulkAdd(backup.words as never[]);
    await db.reviews.bulkAdd(backup.reviews as never[]);
    await db.reviewLogs.bulkAdd(backup.reviewLogs as never[]);
    await db.settings.bulkAdd(backup.settings as never[]);
    if (backup.decks) await db.decks.bulkAdd(backup.decks as never[]);
    if (backup.deckMemberships) await db.deckMemberships.bulkAdd(backup.deckMemberships as never[]);
  });
}
