import type { Word } from '../repositories/db';

export type ReadingSentence = {
  id: string;
  vi: string;
  en: string;
  cefr: string;
  wordId: string;
  lemma: string;
};

export type ReadingLevelFilter = 'All' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

const PLACEHOLDER_EN = 'Nội dung học đang được bổ sung.';

const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();

export function collectReadingSentences(words: Word[]): ReadingSentence[] {
  const seen = new Set<string>();
  const sentences: ReadingSentence[] = [];

  const pushPair = (word: Word, rawEn: string | undefined, rawVi: string | undefined, suffix: string) => {
    const en = rawEn?.trim() ?? '';
    const vi = rawVi?.trim() ?? '';
    if (!en || !vi || en === PLACEHOLDER_EN) return;
    const key = `${normalize(vi)}|${normalize(en)}`;
    if (seen.has(key)) return;
    seen.add(key);
    sentences.push({
      id: `${word.id}:${suffix}`,
      vi,
      en,
      cefr: word.cefr,
      wordId: word.id,
      lemma: word.lemma,
    });
  };

  for (const word of words) {
    if (word.examples?.length) {
      word.examples.forEach((example, index) => {
        pushPair(word, example.en, example.vi, `ex-${index}`);
      });
    }
    if (word.senses?.length) {
      word.senses.forEach((sense, senseIndex) => {
        sense.examples?.forEach((example, exIndex) => {
          pushPair(word, example.en, example.vi, `s-${senseIndex}-${exIndex}`);
        });
      });
    }
    pushPair(word, word.example, word.exampleVi, 'primary');
  }

  return sentences;
}

export function filterReadingSentences(sentences: ReadingSentence[], level: ReadingLevelFilter): ReadingSentence[] {
  if (level === 'All') return sentences;
  return sentences.filter((item) => item.cefr === level);
}

export function pickRandomIndex(length: number, currentIndex: number, random: () => number = Math.random): number {
  if (length <= 1) return 0;
  const candidate = Math.floor(random() * (length - 1));
  return candidate >= currentIndex ? candidate + 1 : candidate;
}
