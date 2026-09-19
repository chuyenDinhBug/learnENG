import { afterEach, describe, expect, it, vi } from 'vitest';
import { CrawlClientError, startCrawl, fetchCrawlStatus, fetchGd2Prompt } from '../../src/features/enrichments/cambridgeCrawlClient';

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok, status,
    json: async () => body,
  } as unknown as Response;
}

describe('cambridgeCrawlClient', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('fetches and decodes crawl status', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ phase: 'idle', options: {}, counters: { done: 0, failed: 0 }, log: [], queue: 5, catalogueTotal: 3002, pendingByLevel: { B2: 2, B1: 1, A2: 1, A1: 1 } })));
    const status = await fetchCrawlStatus();
    expect(status.phase).toBe('idle');
    expect(status.pendingByLevel.B2).toBe(2);
  });

  it('posts start options to the endpoint', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ phase: 'running', options: {}, counters: { done: 0, failed: 0 }, log: [], queue: 5, catalogueTotal: 3002, pendingByLevel: { B2: 2, B1: 1, A2: 1, A1: 1 } }));
    vi.stubGlobal('fetch', fetchMock);
    await startCrawl({ minLevel: 'B2', concurrency: 2, delayMs: 800 });
    const [url, request] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/cambridge-crawl/start');
    expect(JSON.parse(String(request.body))).toMatchObject({ minLevel: 'B2', concurrency: 2, delayMs: 800 });
  });

  it('surfaces safe error messages from the server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ error: 'Đang có job chạy.' }, false, 409)));
    await expect(startCrawl({})).rejects.toThrowError(CrawlClientError);
    await expect(startCrawl({})).rejects.toThrowError('Đang có job chạy.');
  });

  it('returns the GD2 prompt text', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ prompt: 'Dịch...' })));
    await expect(fetchGd2Prompt('B1')).resolves.toBe('Dịch...');
  });
});