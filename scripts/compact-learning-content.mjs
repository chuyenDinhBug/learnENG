import { readFile, writeFile } from 'node:fs/promises';
import { compactCambridgeRecord } from './cambridge-record.mjs';

const output = new URL('../public/data/learning-content.json', import.meta.url);
const records = JSON.parse(await readFile(output, 'utf8'));
const compacted = records.map(record => record.cambridge?.markdown
  ? { ...record, cambridge: compactCambridgeRecord(record.cambridge) }
  : record);
await writeFile(output, JSON.stringify(compacted, null, 2));
console.log(`Compacted ${records.filter(record => record.cambridge?.markdown).length} Cambridge source records.`);
