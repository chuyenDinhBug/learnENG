import { describe, expect, it } from 'vitest';
import { parseBackup } from '../../src/repositories/backup';

describe('parseBackup', () => {
  it('accepts version 1 and 2 backups', () => {
    const base = { exportedAt: '', words: [], reviews: [], reviewLogs: [], settings: [] };
    expect(parseBackup({ ...base, version: 1 }).version).toBe(1);
    expect(parseBackup({ ...base, version: 2, decks: [], deckMemberships: [] }).version).toBe(2);
  });
  it('rejects unrelated JSON', () => {
    expect(() => parseBackup({ hello: 'world' })).toThrow(/không hợp lệ/);
    expect(() => parseBackup({ version: 2, words: [] })).toThrow(/reviews/);
  });
});
