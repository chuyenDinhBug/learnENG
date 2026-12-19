import { readFile, writeFile } from 'node:fs/promises';

const catalogue = JSON.parse(await readFile(new URL('../public/data/oxford-3000.json', import.meta.url), 'utf8'));
const limit = Number(process.argv[2] ?? catalogue.length);
const outputUrl = new URL('../public/data/learning-content.json', import.meta.url);
let existing = [];
try { existing = JSON.parse(await readFile(outputUrl, 'utf8')); } catch { /* first run */ }
const done = new Map(existing.map(item => [item.id, item]));
const targets = catalogue.filter(item => !done.has(item.id)).slice(0, limit);

function pick(phonetics, accent) {
  const sound = phonetics.find(item => item.audio?.includes(`-${accent}.`));
  if (sound) return { ipa: sound.text ?? '', audio: sound.audio ?? '' };
  const likely = accent === 'us' ? phonetics.find(item => item.text?.includes('oʊ')) : phonetics.find(item => item.text?.includes('əʊ'));
  return { ipa: likely?.text ?? phonetics.find(item => item.text)?.text ?? '', audio: likely?.audio ?? '' };
}

async function enrich(item) {
  try {
    const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(item.lemma.replace(/[¹²]/g, ''))}`, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) return { ...done.get(item.id), id: item.id, status: 'not-found', provider: 'dictionaryapi.dev' };
    const entry = (await response.json())[0];
    return { ...done.get(item.id), id: item.id, status: 'ready', provider: 'dictionaryapi.dev', uk: pick(entry.phonetics ?? [], 'uk'), us: pick(entry.phonetics ?? [], 'us'), fetchedAt: new Date().toISOString() };
  } catch { return { ...done.get(item.id), id: item.id, status: 'error', provider: 'dictionaryapi.dev' }; }
}

const concurrency = 5;
for (let index = 0; index < targets.length; index += concurrency) {
  const batch = await Promise.all(targets.slice(index, index + concurrency).map(enrich));
  batch.forEach(item => done.set(item.id, item));
  await writeFile(outputUrl, JSON.stringify([...done.values()], null, 2));
  console.log(`Enriched ${Math.min(index + concurrency, targets.length)} / ${targets.length}`);
  await new Promise(resolve => setTimeout(resolve, 300));
}
await writeFile(outputUrl, JSON.stringify([...done.values()], null, 2));
console.log(`Saved ${done.size} pronunciation records to ${outputUrl.pathname}`);
