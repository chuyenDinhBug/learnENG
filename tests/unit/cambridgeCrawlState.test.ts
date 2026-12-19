import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  emptyState, readJobState, writeJobState, startOf, pushLog,
} from '../../scripts/cambridge-crawl-state.mjs';

describe('cambridge crawl job state', () => {
  it('returns an idle empty state when no file exists', async () => {
    const state = await readJobState('/tmp/does-not-exist-state.json');
    expect(state.phase).toBe('idle');
    expect(state.counters).toEqual({ done: 0, failed: 0 });
    expect(Array.isArray(state.log)).toBe(true);
  });

  it('writes and reads back atomically through a temp dir', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'crawl-state-'));
    const file = path.join(dir, 'job-state.json');
    const state = emptyState({ concurrency: 2, delayMs: 800 });
    await writeJobState(state, file);
    const readBack = await readJobState(file);
    expect(readBack.options).toEqual({ concurrency: 2, delayMs: 800 });
  });

  it('keeps startedAt across startOf calls and sets phase to running', () => {
    const state = startOf(emptyState({}));
    const again = startOf(state);
    expect(again.phase).toBe('running');
    expect(again.startedAt).toBe(state.startedAt);
  });

  it('keeps at most 40 log entries', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'crawl-state-log-'));
    const file = path.join(dir, 'job-state.json');
    const state = startOf(emptyState({}));
    for (let i = 0; i < 50; i += 1) pushLog(state, { lemma: `w${i}`, cefr: 'B2', ok: true });
    await writeJobState(state, file);
    const readBack = await readJobState(file);
    expect(readBack.log).toHaveLength(40);
    expect(readBack.log[0].lemma).toBe('w10');
  });

  it('recovers from a corrupted file', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'crawl-state-bad-'));
    const file = path.join(dir, 'job-state.json');
    await writeJobState({ not: 'the shape' }, file).catch(() => undefined);
    await (await import('node:fs/promises')).writeFile(file, '{broken json');
    const state = await readJobState(file);
    expect(state.phase).toBe('idle');
  });
});