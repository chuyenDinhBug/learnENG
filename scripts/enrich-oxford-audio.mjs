import { readFile, writeFile } from 'node:fs/promises';

const catalogue = JSON.parse(await readFile(new URL('../public/data/oxford-3000.json', import.meta.url), 'utf8'));
const outputUrl = new URL('../public/data/learning-content.json', import.meta.url);
const limit = Number(process.argv[2] ?? catalogue.length);
const existing = JSON.parse(await readFile(outputUrl, 'utf8'));
const records = new Map(existing.map((record) => [record.id, record]));
const targets = catalogue.filter((word) => !records.get(word.id)?.oxfordAudio?.uk || !records.get(word.id)?.oxfordAudio?.us).slice(0, limit);

function extract(html) {
  const urls = [...html.matchAll(/data-src-mp3="(https:\/\/www\.oxfordlearnersdictionaries\.com\/media\/english\/(?:uk|us)_pron\/[^\"]+\.mp3)"/g)].map((match) => match[1]);
  return { uk: urls.find((url) => url.includes('/uk_pron/')), us: urls.find((url) => url.includes('/us_pron/')) };
}

async function enrich(word) {
  const lemma = word.lemma.replace(/[¹²]/g, '');
  try {
    const response = await fetch(`https://www.oxfordlearnersdictionaries.com/definition/english/${encodeURIComponent(lemma)}_1`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) return null;
    const audio = extract(await response.text());
    return audio.uk && audio.us ? audio : null;
  } catch { return null; }
}

const concurrency = 3;
for (let index = 0; index < targets.length; index += concurrency) {
  const batch = await Promise.all(targets.slice(index, index + concurrency).map(async (word) => [word, await enrich(word)]));
  for (const [word, audio] of batch) if (audio) records.set(word.id, { ...records.get(word.id), id: word.id, oxfordAudio: audio, oxfordAudioFetchedAt: new Date().toISOString() });
  await writeFile(outputUrl, JSON.stringify([...records.values()], null, 2));
  console.log(`Oxford audio ${Math.min(index + concurrency, targets.length)} / ${targets.length}`);
  await new Promise((resolve) => setTimeout(resolve, 300));
}
