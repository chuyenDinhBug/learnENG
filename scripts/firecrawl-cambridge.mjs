import { readFile, writeFile } from 'node:fs/promises';
import { cambridgeSlug } from './cambridge-crawl-queue.mjs';

function env(name) {
  if (process.env[name]) return process.env[name];
  return readFile(new URL('../.env.local', import.meta.url), 'utf8').then(text => text.split(/\r?\n/).find(line => line.startsWith(`${name}=`))?.slice(name.length + 1));
}

const key = await env('FIRECRAWL_API_KEY');
if (!key) throw new Error('Set FIRECRAWL_API_KEY in .env.local.');
const lemma = process.argv[2] ?? 'snowball';
const request = { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ url: `https://dictionary.cambridge.org/dictionary/english/${encodeURIComponent(cambridgeSlug(lemma))}`, formats: ['markdown'], onlyMainContent: true, proxy: 'auto', timeout: 60000, storeInCache: true }) };
let response;
let lastError;
for (let attempt = 0; attempt < 3; attempt += 1) {
  try { response = await fetch('https://api.firecrawl.dev/v2/scrape', request); break; }
  catch (error) { lastError = error; await new Promise(resolve => setTimeout(resolve, 1_500 * (attempt + 1))); }
}
if (!response) throw lastError;
const body = await response.text();
if (!response.ok) throw new Error(`Firecrawl ${response.status}: ${body.slice(0, 500)}`);
const result = JSON.parse(body);
await writeFile(new URL(`../public/data/firecrawl-${lemma}.json`, import.meta.url), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ success: result.success, url: result.data?.metadata?.sourceURL, markdownLength: result.data?.markdown?.length ?? 0 }));
