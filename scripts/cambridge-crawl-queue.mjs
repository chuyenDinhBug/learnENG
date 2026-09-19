export const LEVELS = ['B2', 'B1', 'A2', 'A1'];

const RANK = { B2: 0, B1: 1, A2: 2, A1: 3 };

export function buildCrawlQueue({ catalogue, records, minLevel = null, limit }) {
  const minRank = minLevel ? RANK[minLevel] : Infinity;
  const pending = catalogue
    .filter((item) => !records.get(item.id)?.cambridge)
    .filter((item) => item.cefr === undefined || RANK[item.cefr] <= minRank)
    .sort((a, b) => RANK[a.cefr] - RANK[b.cefr] || a.lemma.localeCompare(b.lemma));
  const sliced = Number.isFinite(Number(limit)) && Number(limit) > 0 ? pending.slice(0, Number(limit)) : pending;
  return sliced.map((item) => ({ id: item.id, lemma: item.lemma, cefr: item.cefr }));
}