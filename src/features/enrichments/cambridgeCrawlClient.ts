const fallbackMessage = 'Không thể điều khiển crawl Cambridge lúc này.';

export class CrawlClientError extends Error {
  readonly isSafeForUser = true;
  constructor(message = fallbackMessage) {
    super(message);
    this.name = 'CrawlClientError';
  }
}

export type CrawlPhase = 'idle' | 'running' | 'paused' | 'stopping' | 'finished';

export type CrawlStatus = {
  phase: CrawlPhase;
  options: { minLevel?: string | null; limit?: number; concurrency?: number; delayMs?: number };
  counters: { done: number; failed: number };
  log: Array<{ lemma: string; cefr: string; ok: boolean; error?: string }>;
  queue: number;
  catalogueTotal: number;
  pendingByLevel: Record<string, number>;
};

export type CrawlOptions = {
  minLevel?: string | null;
  limit?: number;
  concurrency?: number;
  delayMs?: number;
};

export type CrawlAction = 'start' | 'pause' | 'resume' | 'stop';

export type CrawlStartOptions = CrawlOptions;

export function isCrawlStatus(body: unknown): body is CrawlStatus {
  if (!body || typeof body !== 'object') return false;
  const candidate = body as Partial<CrawlStatus>;
  const logOk = Array.isArray(candidate.log) && candidate.log.every(
    (entry): boolean => entry
      && typeof entry.lemma === 'string'
      && typeof entry.cefr === 'string'
      && typeof entry.ok === 'boolean'
      && (entry.error === undefined || typeof entry.error === 'string'),
  );
  return (['idle', 'running', 'paused', 'stopping', 'finished'] as CrawlPhase[]).includes((candidate.phase ?? '') as CrawlPhase)
    && typeof candidate.counters?.done === 'number'
    && typeof candidate.counters?.failed === 'number'
    && logOk
    && typeof candidate.queue === 'number'
    && typeof candidate.catalogueTotal === 'number'
    && candidate.pendingByLevel !== undefined
    && typeof candidate.pendingByLevel === 'object';
}

async function request(path: string, init?: RequestInit): Promise<CrawlStatus> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new CrawlClientError();
  }
  const body: unknown = await response?.json?.().catch(() => undefined);
  const message = body && typeof body === 'object' && typeof (body as { error?: string }).error === 'string'
    ? (body as { error: string }).error
    : fallbackMessage;
  if (!response.ok) throw new CrawlClientError(message);
  if (!isCrawlStatus(body)) throw new CrawlClientError();
  return body;
}

const post = (path: string, body: CrawlStartOptions = {}, signal?: AbortSignal) =>
  request(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });

export function fetchCrawlStatus(signal?: AbortSignal) {
  return request('/api/cambridge-crawl/status', { signal });
}
export function startCrawl(options: CrawlStartOptions, signal?: AbortSignal) {
  return post('/api/cambridge-crawl/start', options, signal);
}
export function pauseCrawl(signal?: AbortSignal) {
  return post('/api/cambridge-crawl/pause', {}, signal);
}
export function resumeCrawl(signal?: AbortSignal) {
  return post('/api/cambridge-crawl/resume', {}, signal);
}
export function stopCrawl(signal?: AbortSignal) {
  return post('/api/cambridge-crawl/stop', {}, signal);
}

export async function fetchGd2Prompt(minLevel: string | null, signal?: AbortSignal): Promise<string> {
  const query = minLevel ? `?minLevel=${minLevel}` : '';
  let response: Response;
  try {
    response = await fetch(`/api/cambridge-crawl/prompt${query}`, { signal });
  } catch {
    throw new CrawlClientError();
  }
  const body: unknown = await response?.json?.().catch(() => undefined);
  if (!response.ok) {
    const message = body && typeof body === 'object' && typeof (body as { error?: string }).error === 'string' ? (body as { error: string }).error : fallbackMessage;
    throw new CrawlClientError(message);
  }
  if (!body || typeof body !== 'object' || typeof (body as { prompt?: string }).prompt !== 'string') throw new CrawlClientError();
  return (body as { prompt: string }).prompt;
}