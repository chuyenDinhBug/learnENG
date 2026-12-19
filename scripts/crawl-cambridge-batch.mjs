import { readFile, writeFile } from 'node:fs/promises';
import { runConcurrent } from './crawl-runner.mjs';
import { compactCambridgeRecord } from './cambridge-record.mjs';
import { cambridgeSlug } from './cambridge-crawl-queue.mjs';

const keyText = await readFile(new URL('../.env.local', import.meta.url), 'utf8');
const key = keyText.split(/\r?\n/).find(line => line.startsWith('FIRECRAWL_API_KEY='))?.slice('FIRECRAWL_API_KEY='.length);
if (!key) throw new Error('Missing FIRECRAWL_API_KEY in .env.local.');
const limit = Number(process.argv[2] ?? 50);
const concurrency = Number(process.env.CRAWL_CONCURRENCY ?? 6);
const rank = { B2: 0, B1: 1, A2: 2, A1: 3 };
const catalogue = JSON.parse(await readFile(new URL('../public/data/oxford-3000.json', import.meta.url), 'utf8'));
const output = new URL('../public/data/learning-content.json', import.meta.url);
let existing = []; try { existing = JSON.parse(await readFile(output, 'utf8')); } catch { /* first run */ }
const records = new Map(existing.map(record => [record.id, record]));
const pending = catalogue.filter(word => records.get(word.id)?.status !== 'cambridge-ready').sort((a, b) => rank[a.cefr] - rank[b.cefr] || a.lemma.localeCompare(b.lemma)).slice(0, limit);
const clean = value => value.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
function parse(markdown) { const ipa = [...markdown.matchAll(/\buk\s+Your browser[^/]*\/([^/\n]+)\/us\s+Your browser[^/]*\/([^/\n]+)\//gi)][0]; const examples = clean(markdown).split(/(?<=[.!?])\s+/).filter(sentence => sentence.length > 35 && sentence.length < 260 && /[a-z]{3}/i.test(sentence)).slice(0, 5); return { ipa: ipa ? { uk: `/${ipa[1]}/`, us: `/${ipa[2]}/` } : null, examples }; }
async function scrape(lemma) { const request = { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ url: `https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(lemma)}`, formats: ['markdown'], onlyMainContent: true, proxy: 'auto', timeout: 60000, storeInCache: true }) }; for (let attempt = 0; attempt < 3; attempt += 1) { try { const response = await fetch('https://api.firecrawl.dev/v2/scrape', request); if (response.status === 429) throw new Error('RATE_LIMIT'); if (!response.ok) throw new Error(`HTTP_${response.status}`); return await response.json(); } catch (error) { if (String(error).includes('RATE_LIMIT') || attempt === 2) throw error; await new Promise(resolve => setTimeout(resolve, 1200 * (attempt + 1))); } } }
let stoppedForRateLimit = false;
let completed = 0;
let checkpoint = Promise.resolve();
const saveCheckpoint = () => {
  checkpoint = checkpoint.then(() => writeFile(output, JSON.stringify([...records.values()], null, 2)));
  return checkpoint;
};
await runConcurrent(pending, concurrency, async word => {
  if (stoppedForRateLimit) return;
  try {
    const result = await scrape(cambridgeSlug(word.lemma));
    const markdown = result.data?.markdown ?? '';
    const parsed = parse(markdown);
    records.set(word.id, { ...records.get(word.id), id: word.id, status: 'cambridge-ready', cambridge: compactCambridgeRecord({ url: result.data?.metadata?.sourceURL, ipa: parsed.ipa, examples: parsed.examples, fetchedAt: new Date().toISOString() }) });
    completed += 1;
    console.log(`${completed}/${pending.length} ${word.cefr} ${word.lemma}`);
  } catch (error) {
    const rateLimited = String(error).includes('RATE_LIMIT');
    records.set(word.id, { ...records.get(word.id), id: word.id, status: rateLimited ? 'rate-limited' : 'cambridge-error', error: String(error) });
    stoppedForRateLimit ||= rateLimited;
  }
  await saveCheckpoint();
  if (!stoppedForRateLimit) await new Promise(resolve => setTimeout(resolve, 350));
});
await checkpoint;
const all = [...records.values()];
await writeFile(new URL('../public/data/learning-content.manifest.json', import.meta.url), JSON.stringify({ schemaVersion: 2, total: catalogue.length, cambridgeReady: all.filter(record => record.status === 'cambridge-ready').length, generatedAt: new Date().toISOString() }, null, 2));
