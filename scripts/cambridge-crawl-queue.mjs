export const LEVELS = ['B2', 'B1', 'A2', 'A1'];

const RANK = { B2: 0, B1: 1, A2: 2, A1: 3 };

export function cambridgeSlug(lemma = '') {
  return lemma
    .replace(/[¹²]/g, '')          // chữ viết trên trong danh sách Oxford
    .replace(/\([^)]*\)/g, '')     // phân biệt nghĩa: "rock (music)" → "rock"
    .replace(/\d+/g, '')           // homograph: "last1", "lie2" → "last", "lie"
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildCrawlQueue({ catalogue, records, minLevel = null, limit }) {
  const minRank = minLevel ? RANK[minLevel] : Infinity;
  const pending = catalogue
    .filter((item) => !records.get(item.id)?.cambridge)
    .filter((item) => item.cefr === undefined || RANK[item.cefr] <= minRank)
    .filter((item) => !item.lemma?.includes('.')) // loại dòng rác từ PDF: "adv. B1", "n. B1", …
    .sort((a, b) => RANK[a.cefr] - RANK[b.cefr] || a.lemma.localeCompare(b.lemma));
  const sliced = Number.isFinite(Number(limit)) && Number(limit) > 0 ? pending.slice(0, Number(limit)) : pending;
  return sliced.map((item) => ({ id: item.id, lemma: item.lemma, cefr: item.cefr }));
}