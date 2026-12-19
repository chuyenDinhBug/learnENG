import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const level = (process.argv[2] ?? 'B2').toLowerCase();
const outDir = join(root, 'cambridge-gd2-output', level);
mkdirSync(outDir, { recursive: true });

const names = process.argv.slice(3);
if (!names.length) { console.error('usage: node scripts/gd2-vi-skeleton.mjs <LEVEL> batch-NN-### ...'); process.exit(1); }

for (const name of names) {
  const wordlist = JSON.parse(readFileSync(join(outDir, `${name}.wordlist.json`), 'utf8'));
  const skeleton = wordlist.map(({ id, entries }) => ({
    id,
    senses: entries.map((entry) => ({
      vi: '',
      examples: (entry.examples ?? []).map(() => ''),
    })),
  }));
  writeFileSync(join(outDir, `${name}.vi.json`), JSON.stringify(skeleton, null, 2), 'utf8');
  console.log(`skeleton ${name}.vi.json (${wordlist.length} từ)`);
}