import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const level = process.argv[2]?.toLowerCase();
const basename = process.argv[3];
if (!level || !basename) { console.error('usage: node scripts/gd2-merge-vi.mjs <LEVEL> batch-NN-###'); process.exit(1); }
const outDir = join(root, 'cambridge-gd2-output', level);

const wordlist = JSON.parse(readFileSync(join(outDir, `${basename}.wordlist.json`), 'utf8'));
const viFile = join(outDir, `${basename}.vi.json`);
const viRecords = JSON.parse(readFileSync(viFile, 'utf8'));
const viById = new Map((Array.isArray(viRecords) ? viRecords : []).map((r) => [r.id, r]));

const errors = [];
const output = wordlist.map((word) => {
  const viRec = viById.get(word.id);
  if (!viRec || !Array.isArray(viRec.senses)) {
    errors.push(`[${word.id}] thiếu bản dịch vi`);
    return null;
  }
  const pos = word.entries.find((s) => s.pos)?.pos ?? '';
  const senses = word.entries.map((entry, i) => {
    const vs = viRec.senses[i];
    if (!vs) { errors.push(`[${word.id}] senses[${i}] thiếu vi`); return null; }
    if (typeof vs.vi !== 'string' || !vs.vi.trim()) errors.push(`[${word.id}] senses[${i}].vi rỗng`);
    const examples = (entry.examples ?? []).map((en, j) => {
      const v = vs.examples?.[j];
      if (!v || !String(v).trim()) errors.push(`[${word.id}] senses[${i}].examples[${j}].vi rỗng`);
      return { en, vi: v ?? '' };
    });
    return {
      id: entry.id,
      cefr: entry.cefr,
      senseEn: entry.senseEn,
      vi: vs.vi,
      examples,
    };
  });
  return {
    id: word.id,
    lemma: word.lemma,
    cefr: word.cefr,
    ...(pos ? { pos } : {}),
    ...(word.ipa ? { ipa: word.ipa } : {}),
    senses,
  };
});

const valid = output.filter((x) => x !== null);
if (errors.length) {
  console.error(`FAIL ${basename}: ${errors.length} lỗi`);
  for (const e of errors.slice(0, 10)) console.error(`   - ${e}`);
  process.exit(1);
}

writeFileSync(join(outDir, `${basename}.json`), JSON.stringify(output, null, 2), 'utf8');
console.log(`OK ${basename}: ghi ${basename}.json (${valid.length}/${wordlist.length} từ)`);