import { queueAfterRating } from './reviewQueue';
import type { Rating } from './scheduler';

export type SessionMode = 'learn' | 'review' | 'browse';
export type ReviewSession = {
  mode: SessionMode;
  queue: string[];
  total: number;
  completed: number;
  again: number;
  skipped: number;
  remaining: number;
  startedAt: number;
};

export function createReviewSession(ids: string[], mode: SessionMode, startedAt = Date.now()): ReviewSession {
  return { mode, queue: ids, total: ids.length, completed: 0, again: 0, skipped: 0, remaining: ids.length, startedAt };
}

export function advanceSession(session: ReviewSession, wordId: string, rating: Rating): ReviewSession {
  const queue = queueAfterRating(session.queue, wordId, rating);
  const completed = rating === 'again' ? session.completed : session.completed + 1;
  const again = rating === 'again' ? session.again + 1 : session.again;
  return { ...session, queue, completed, again, remaining: queue.length };
}

export function skipSessionCard(session: ReviewSession, wordId: string): ReviewSession {
  const currentIndex = session.queue.indexOf(wordId);
  const queue = currentIndex < 0 ? session.queue : session.queue.slice(currentIndex + 1);
  return { ...session, queue, skipped: session.skipped + 1, remaining: queue.length };
}
