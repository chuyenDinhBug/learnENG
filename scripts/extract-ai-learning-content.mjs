import { readFile, writeFile } from 'node:fs/promises';

const source = new URL('../public/data/learning-content.json', import.meta.url);
const output = new URL('../public/data/ai-learning-content.json', import.meta.url);
const records = JSON.parse(await readFile(source, 'utf8'));
const extracted = records
  .filter(record => record.aiLearning?.vi && record.aiLearning.examples?.length === 5)
  .map(record => ({ id: record.id, aiLearning: record.aiLearning }));
await writeFile(output, JSON.stringify(extracted, null, 2));
console.log(`Extracted ${extracted.length} AI learning records.`);
