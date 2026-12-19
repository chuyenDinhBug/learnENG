import { readFile, writeFile } from 'node:fs/promises';

const batchPath = process.argv[2];
if (!batchPath) throw new Error('Usage: node scripts/merge-ai-learning-batch.mjs <batch.json>');

const output = new URL('../public/data/ai-learning-content.json', import.meta.url);
const [records, batch] = await Promise.all([
  readFile(output, 'utf8').then(JSON.parse),
  readFile(batchPath, 'utf8').then(JSON.parse),
]);
for (const item of batch) {
  if (!item.id || !item.aiLearning?.vi || item.aiLearning.examples?.length !== 5) throw new Error(`Invalid generated learning record: ${item.id ?? 'unknown'}`);
  const index = records.findIndex(record => record.id === item.id);
  if (index < 0) records.push(item);
  else records[index] = { ...records[index], aiLearning: item.aiLearning };
}
await writeFile(output, JSON.stringify(records, null, 2));
console.log(`Merged ${batch.length} generated learning records.`);
