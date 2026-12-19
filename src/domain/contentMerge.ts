export type GeneratedLearning = {
  vi?: string;
  usage?: string;
  context?: string;
  examples?: Array<{ en: string; vi: string }>;
};

type LearningWord = {
  vi: string;
  example: string;
  exampleVi: string;
  uk: string;
  us: string;
};

export function mergeLearningContent<T extends LearningWord>(word: T, generated?: GeneratedLearning): T {
  const firstExample = generated?.examples?.[0];
  if (!generated?.vi && !firstExample) return word;
  return {
    ...word,
    vi: generated.vi || word.vi,
    example: firstExample?.en || word.example,
    exampleVi: firstExample?.vi || word.exampleVi,
  };
}
