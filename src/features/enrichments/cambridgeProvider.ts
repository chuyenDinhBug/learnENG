export function cambridgeUrl(lemma: string) { return `https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(lemma.trim().toLowerCase())}`; }
export const sourceFrameTimeoutMs = 5_000;
