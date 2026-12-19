import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { jsonrepair } from 'jsonrepair';

const root = new URL('..', import.meta.url).pathname;
const level = process.argv[2]?.toLowerCase() ?? 'b2';
const outDir = join(root, 'cambridge-gd2-output', level);

const files = readdirSync(outDir).filter((f) => /^batch-\d+-\d+\.json$/.test(f)).sort();

function isValidJson(text) {
  try { JSON.parse(text); return true; } catch { return false; }
}

function repairJson(raw) {
  if (!raw.trim()) return null;
  if (isValidJson(raw)) return raw;
  try {
    const repaired = jsonrepair(raw);
    if (isValidJson(repaired)) return repaired;
  } catch {}
  return null;
}

let total = 0;
let fail = 0;

for (const file of files) {
  const wordlist = JSON.parse(readFileSync(join(outDir, file.replace(/\.json$/, '.wordlist.json')), 'utf8'));
  const wordById = new Map(wordlist.map((w) => [w.id, w]));
  const raw = readFileSync(join(outDir, file), 'utf8');
  const repaired = repairJson(raw);
  const errors = [];
  let records = [];
  if (repaired === null) {
    errors.push('JSON KHÔNG hợp lệ (kể cả sau repair)');
  } else {
    records = JSON.parse(repaired);
    if (!Array.isArray(records)) { errors.push('Gốc phải là mảng'); }
  }

  if (Array.isArray(records)) {
    const seen = new Set();
    for (const record of records) {
      if (!record || typeof record !== 'object' || typeof record.id !== 'string') { errors.push('Có record thiếu id'); continue; }
      seen.add(record.id);
      const src = wordById.get(record.id);
      if (!src) { errors.push(`[${record.id}] id không có trong wordlist`); continue; }
      if (record.lemma !== src.lemma) errors.push(`[${record.id}] lemma sai: "${record.lemma}" != "${src.lemma}"`);
      if (!Array.isArray(record.senses) || record.senses.length !== src.entries.length) {
        errors.push(`[${record.id}] senses ${record.senses?.length ?? 0} != entries ${src.entries.length}`);
        continue;
      }
      for (let i = 0; i < src.entries.length; i++) {
        const expected = src.entries[i];
        const sense = record.senses[i];
        if (!sense || typeof sense !== 'object') { errors.push(`[${record.id}] sense[${i}] thiếu`); continue; }
        if (sense.id !== expected.id) errors.push(`[${record.id}] sense[${i}].id=${sense.id} != ${expected.id}`);
        if (sense.cefr !== expected.cefr) errors.push(`[${record.id}] sense[${i}].cefr="${sense.cefr}" != "${expected.cefr}"`);
        if (sense.senseEn !== expected.senseEn) errors.push(`[${record.id}] sense[${i}].senseEn bị sửa (bắt đầu "${String(sense.senseEn).slice(0, 40)}")`);
        if (typeof sense.vi !== 'string' || !sense.vi.trim()) errors.push(`[${record.id}] sense[${i}].vi rỗng`);
        const exps = sense.examples ?? [];
        if (!Array.isArray(sense.examples)) errors.push(`[${record.id}] sense[${i}].examples không phải mảng`);
        if (exps.length !== expected.examples.length) {
          errors.push(`[${record.id}] sense[${i}].examples ${exps.length} != ${expected.examples.length}`);
        } else {
          for (let j = 0; j < expected.examples.length; j++) {
            const ex = exps[j];
            if (!ex || typeof ex !== 'object') { errors.push(`[${record.id}] sense[${i}].examples[${j}] thiếu`); continue; }
            if (ex.en !== expected.examples[j]) errors.push(`[${record.id}] sense[${i}].examples[${j}].en bị sửa`);
            if (typeof ex.vi !== 'string' || !ex.vi.trim()) errors.push(`[${record.id}] sense[${i}].examples[${j}].vi rỗng`);
          }
        }
      }
    }
    const missing = wordlist.filter((w) => !seen.has(w.id));
    if (missing.length) errors.push(`Thiếu ${missing.length} từ: ${missing.slice(0, 5).map((m) => m.id).join(', ')}`);
  }

  const status = errors.length === 0 ? 'OK ' : `FAIL`;
  if (errors.length === 0) {
    console.log(`${status} ${file}: ${records.length}/${wordlist.length} từ hợp lệ`);
    total++;
  } else {
    console.log(`${status} ${file}: ${errors.length} lỗi`);
    for (const e of errors.slice(0, 8)) console.log(`   - ${e}`);
    if (errors.length > 8) console.log(`   ... và ${errors.length - 8} lỗi nữa`);
    fail++;
  }
}

console.log(`\nTổng: ${total} file OK, ${fail} file lỗi`);
process.exit(fail ? 1 : 0);