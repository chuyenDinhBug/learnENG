/** Formats a headword with an optional compact part-of-speech note. */
export function wordLabel(lemma: string, partOfSpeech?: string): string {
  return partOfSpeech ? `${lemma} (${partOfSpeech})` : lemma;
}
