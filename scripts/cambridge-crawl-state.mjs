import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const STATE_FILE = path.join(process.cwd(), '.cambridge-crawl', 'job-state.json');
const MAX_LOG = 40;

export function emptyState(options = {}) {
  return { version: 1, phase: 'idle', options, startedAt: null, finishedAt: null, log: [], counters: { done: 0, failed: 0 } };
}

function normalize(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    version: 1,
    phase: ['idle', 'running', 'paused', 'stopping', 'finished'].includes(raw.phase) ? raw.phase : base.phase,
    options: raw.options && typeof raw.options === 'object' ? raw.options : base.options,
    startedAt: raw.startedAt ?? base.startedAt,
    finishedAt: raw.finishedAt ?? base.finishedAt,
    log: Array.isArray(raw.log) ? raw.log.slice(-MAX_LOG) : base.log,
    counters: {
      done: Number.isFinite(raw.counters?.done) ? raw.counters.done : 0,
      failed: Number.isFinite(raw.counters?.failed) ? raw.counters.failed : 0,
    },
  };
}

export async function readJobState(fileUrl = STATE_FILE) {
  try {
    return normalize(JSON.parse(await readFile(fileUrl, 'utf8')));
  } catch {
    return emptyState({});
  }
}

export async function writeJobState(state, fileUrl = STATE_FILE) {
  const parsed = typeof fileUrl === 'string' ? fileUrl : new URL(fileUrl).pathname;
  await mkdir(path.dirname(parsed), { recursive: true });
  const tmp = `${parsed}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(normalize(state), null, 2));
  await rename(tmp, parsed);
}

export function startOf(state) {
  return { ...normalize(state), phase: 'running', startedAt: state.startedAt ?? new Date().toISOString() };
}

export function pushLog(state, entry) {
  state.log = [...state.log, entry].slice(-MAX_LOG);
}