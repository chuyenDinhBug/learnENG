import { db, type Word } from '../../repositories/db';

export async function saveCambridgeEnrichment(updated: Word[]): Promise<void> {
  await db.words.bulkPut(updated);
}