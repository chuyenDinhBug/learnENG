import { readFile, writeFile } from 'node:fs/promises';

export async function writeLearningContent(records, fileUrl) {
  await writeFile(fileUrl, JSON.stringify([...records.values()], null, 2));
}

export async function writeCrawlManifest(records, catalogueTotal, manifestUrl) {
  await writeFile(manifestUrl, JSON.stringify({
    schemaVersion: 2,
    total: catalogueTotal,
    cambridgeReady: [...records.values()].filter((record) => record.status === 'cambridge-ready').length,
    generatedAt: new Date().toISOString(),
  }, null, 2));
}

export async function loadContentFiles({ contentUrl, manifestUrl }) {
  let existing = [];
  try { existing = JSON.parse(await readFile(contentUrl, 'utf8')); } catch { /* first run */ }
  const records = new Map(existing.map((record) => [record.id, record]));
  return { records };
}