import { schedule, type Rating } from '../../domain/scheduler';
import { db, type Review } from '../../repositories/db';
export async function dueWords(now = Date.now()) { const reviews = await db.reviews.where('dueAt').belowOrEqual(now).toArray(); return db.words.bulkGet(reviews.map(review => review.wordId)); }
export async function progressSummary(now = Date.now()) { const reviews = await db.reviews.toArray(); const due = reviews.filter(review => review.dueAt <= now).length; const reviewed = reviews.filter(review => review.reps > 0).length; const successful = reviews.reduce((total, review) => total + Math.max(0, review.reps - review.lapses), 0); return { due, reviewed, accuracy: reviewed ? Math.round((successful / reviews.reduce((total, review) => total + review.reps, 0)) * 100) : 0 }; }
export async function recordReview(wordId: string, rating: Rating, now = Date.now()): Promise<Review> {
  const existing = await db.reviews.get(wordId);
  const current: Review = existing ?? { id: wordId, wordId, dueAt: now, reps: 0, lapses: 0, intervalDays: 0 };
  const next = { ...current, ...schedule(current, rating, now) };
  await db.transaction('rw', db.reviews, db.reviewLogs, async () => {
    await db.reviews.put(next);
    await db.reviewLogs.add({ wordId, rating, reviewedAt: now, dueAt: next.dueAt });
  });
  return next;
}

export async function reviewHistory(wordId: string) {
  return db.reviewLogs.where('wordId').equals(wordId).reverse().sortBy('reviewedAt');
}

export async function saveVisual(wordId: string, visual: { url: string; alt: string }) {
  const word = await db.words.get(wordId);
  if (!word) throw new Error(`Missing word for ${wordId}`);
  await db.words.put({ ...word, visualUrl: visual.url, visualAlt: visual.alt });
}

export async function reviewTimestamps(): Promise<number[]> {
  const logs = await db.reviewLogs.toArray();
  return logs.map((log) => log.reviewedAt);
}
