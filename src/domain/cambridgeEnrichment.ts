export const MISSING_VI_PLACEHOLDER = 'Chưa có nghĩa tiếng Việt';
export const DEFAULT_BATCH_SIZE = 100;
export const MAX_BATCH_SIZE = 300;

export type CambridgeSense = { id: number; cefr: string; senseEn: string; vi: string; examples: Array<{ en: string; vi: string }> };

export type WordLike = {
  id: string;
  vi?: string;
  example?: string;
  exampleVi?: string;
  examples?: Array<{ en: string; vi: string }>;
};

export function isMissingMeaning(word: Pick<WordLike, 'vi'>): boolean {
  return !word.vi || word.vi === MISSING_VI_PLACEHOLDER;
}

export function isMissingExamples(word: WordLike): boolean {
  const hasBilingualExample = (word.examples ?? []).some(example => Boolean(example.en?.trim() && example.vi?.trim()));
  const hasSingleExamplePair = Boolean(word.example?.trim() && word.exampleVi?.trim());
  return !hasBilingualExample && !hasSingleExamplePair;
}

export function isMissingContent(word: WordLike): boolean {
  return isMissingMeaning(word) || isMissingExamples(word);
}

export function filterPendingWords<T extends WordLike>(words: T[], batchSize: number): T[] {
  return words.filter(isMissingContent).slice(0, Math.max(1, Math.floor(batchSize)));
}

export function flattenSenses(senses: CambridgeSense[]): { vi: string; examples: Array<{ en: string; vi: string }> } {
  const examples = senses.flatMap(sense => sense.examples ?? []);
  const vi = senses.length === 1 ? senses[0].vi : senses.map((sense, index) => `${index + 1}. ${sense.vi}`).join('; ');
  return { vi, examples };
}