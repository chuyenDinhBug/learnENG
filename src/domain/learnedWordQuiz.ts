import { MISSING_VI_PLACEHOLDER } from './cambridgeEnrichment';
import type { Review, Word } from '../repositories/db';

export type QuizMode = 'en-to-vi' | 'vi-to-en' | 'type-en';

export type QuizQuestion = {
  word: Word;
  options: Word[];
};

const cleanLemma = (lemma: string) => lemma.replace(/[¹²³]/g, '').trim();

export function hasRealMeaning(word: Pick<Word, 'vi'>): boolean {
  const vi = word.vi?.trim() ?? '';
  return Boolean(vi && vi !== MISSING_VI_PLACEHOLDER);
}

export function getLearnedWords(words: Word[], reviews: Review[]): Word[] {
  const learnedIds = new Set(reviews.filter((review) => review.reps > 0).map((review) => review.wordId));
  return words.filter((word) => learnedIds.has(word.id));
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
  }
  return result;
}

export function buildQuizQuestions(
  sourceWords: Word[],
  distractorPool: Word[],
  count: number,
  random: () => number = Math.random,
): QuizQuestion[] {
  const usable = sourceWords.filter(hasRealMeaning);
  const pool = usable.length ? usable : sourceWords;
  const chosen = shuffle(pool, random).slice(0, Math.min(count, pool.length));
  const candidates = distractorPool.filter(hasRealMeaning);
  const fallbackPool = candidates.length >= 4 ? candidates : distractorPool;

  return chosen.map((word) => {
    const distractors = shuffle(
      fallbackPool.filter((item) => item.id !== word.id && item.vi !== word.vi),
      random,
    ).slice(0, 3);
    const options = shuffle([word, ...distractors], random);
    return { word, options };
  });
}

export function checkTypedWordAnswer(input: string, word: Pick<Word, 'lemma'>): boolean {
  const normalizedInput = input.trim().replace(/\s+/g, ' ').toLowerCase();
  const expected = cleanLemma(word.lemma).toLowerCase();
  return Boolean(normalizedInput && normalizedInput === expected);
}

export function formatLemma(lemma: string): string {
  return cleanLemma(lemma);
}
