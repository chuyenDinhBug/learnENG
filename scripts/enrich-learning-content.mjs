import { readFile, writeFile } from 'node:fs/promises';

const catalogue = JSON.parse(await readFile(new URL('../public/data/oxford-3000.json', import.meta.url), 'utf8'));
const file = new URL('../public/data/learning-content.json', import.meta.url);
let current = [];
try { current = JSON.parse(await readFile(file, 'utf8')); } catch { /* first pass */ }
const records = new Map(current.map(record => [record.id, record]));
const batchSize = Number(process.argv[2] ?? 50);
const pending = catalogue.filter(item => !records.get(item.id)?.definition).slice(0, batchSize);

const clean = (value = '') => value.replace(/\s+/g, ' ').trim();
async function enrich(item) {
  try {
    const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(item.lemma.replace(/[¹²]/g, ''))}`, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) return { ...records.get(item.id), id: item.id, status: 'not-found', provider: 'dictionaryapi.dev' };
    const entry = (await response.json())[0];
    const first = entry.meanings?.flatMap(meaning => meaning.definitions ?? []).find(definition => definition.definition);
    return { ...records.get(item.id), id: item.id, status: first ? 'needs-translation' : 'incomplete', provider: 'dictionaryapi.dev', definition: clean(first?.definition), example: clean(first?.example), fetchedAt: new Date().toISOString() };
  } catch { return { ...records.get(item.id), id: item.id, status: 'error', provider: 'dictionaryapi.dev' }; }
}

for (let index = 0; index < pending.length; index += 5) {
  const batch = await Promise.all(pending.slice(index, index + 5).map(enrich));
  batch.forEach(record => records.set(record.id, record));
  await writeFile(file, JSON.stringify([...records.values()], null, 2));
  console.log(`Content ${Math.min(index + 5, pending.length)} / ${pending.length}`);
  await new Promise(resolve => setTimeout(resolve, 300));
}
const values = [...records.values()];
await writeFile(new URL('../public/data/learning-content.manifest.json', import.meta.url), JSON.stringify({ schemaVersion: 1, total: catalogue.length, pronunciationReady: values.filter(x => x.uk?.ipa || x.us?.ipa).length, definitionsReady: values.filter(x => x.definition).length, vietnameseReady: values.filter(x => x.glossVi && x.exampleVi).length, generatedAt: new Date().toISOString() }, null, 2));
