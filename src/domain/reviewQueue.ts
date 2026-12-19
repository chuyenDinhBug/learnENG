import type { Rating } from './scheduler';

export function queueAfterRating(queue: string[], wordId: string, rating: Rating) {
  const currentIndex = queue.indexOf(wordId);
  const remaining = currentIndex < 0 ? queue : queue.slice(currentIndex + 1);
  return rating === 'again' ? [...remaining, wordId] : remaining;
}
