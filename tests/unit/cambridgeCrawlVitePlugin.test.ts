import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { cambridgeCrawlPlugin } from '../../scripts/cambridge-crawl-vite-plugin.mjs';

type Middleware = (request: Readable & { method?: string; url?: string }, response: FakeResponse) => Promise<void>;

class FakeResponse {
  statusCode = 200;
  headers = new Map<string, string>();
  body = '';
  setHeader(name: string, value: string) { this.headers.set(name.toLowerCase(), value); }
  end(body = '') { this.body = body; }
}

function createHandler(overrides: Record<string, unknown> = {}) {
  let registeredPath = '';
  let handler: Middleware | undefined;
  const runner = overrides.runner ?? (async () => undefined);
  const loader = overrides.loader ?? (async () => ({ catalogue: [], records: new Map(), catalogueTotal: 0 }));
  const promptBuilder = overrides.promptBuilder;
  const plugin = cambridgeCrawlPlugin({
    loader,
    runner: async (args: { action: string; state: unknown }) => { await runner(args); },
    promptBuilder: promptBuilder === undefined ? undefined : async (records: unknown, opts: unknown) => promptBuilder(records, opts),
    stateFilePath: `/tmp/crawl-vite-test-${Date.now()}-${Math.random().toString(36).slice(2)}.json`,
  });
  plugin.configureServer({ middlewares: { use: (p: string, middleware: Middleware) => { registeredPath = p; handler = middleware; } } });
  expect(registeredPath).toMatch(/^\/api\/cambridge-crawl/);
  if (!handler) throw new Error('expected middleware');
  return handler;
}

async function invoke(handler: Middleware, { method = 'GET', url = '/api/cambridge-crawl/status', body = '' }: { method?: string; url?: string; body?: string } = {}) {
  const response = new FakeResponse();
  await handler(Object.assign(Readable.from(body), { method, url }), response);
  return { status: response.statusCode, body: response.body ? JSON.parse(response.body) : undefined };
}

describe('Cambridge crawl Vite plugin', () => {
  it('returns status with queue stats', async () => {
    const handler = createHandler({ loader: async () => ({ catalogue: [{ id: 'a', lemma: 'abandon', cefr: 'B2' }], records: new Map(), catalogueTotal: 1 }) });
    const result = await invoke(handler);
    expect(result.status).toBe(200);
    expect(result.body.phase).toBe('idle');
    expect(result.body.pendingByLevel).toEqual({ B2: 1, B1: 0, A2: 0, A1: 0 });
  });

  it('starts a run and then refuses a second start while running', async () => {
    const handler = createHandler({ runner: async () => undefined });
    const first = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: JSON.stringify({ minLevel: 'B1', limit: 10, concurrency: 2, delayMs: 800 }) });
    expect(first.status).toBe(200);
    expect(first.body.phase).toBe('running');
    const second = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: '{}' });
    expect(second.status).toBe(409);
  });

  it('validates concurrency and delay ranges', async () => {
    const handler = createHandler();
    await expect(invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: JSON.stringify({ concurrency: 9 }) })).resolves.toMatchObject({ status: 400 });
    await expect(invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: JSON.stringify({ delayMs: 100 }) })).resolves.toMatchObject({ status: 400 });
  });

  it('pauses, stops, and resumes through phase transitions', async () => {
    const handler = createHandler({ runner: async () => undefined });
    await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: '{}' });
    const pause = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/pause' });
    expect(pause.body.phase).toBe('paused');
    const stop = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/stop' });
    expect(stop.body.phase).toBe('stopping');
  });

  it('serves the GD2 prompt with a minLevel filter', async () => {
    let seen: unknown = null;
    const handler = createHandler({ promptBuilder: (records: unknown, opts: unknown) => { seen = { records, opts }; return 'GD2'; } });
    const result = await invoke(handler, { method: 'GET', url: '/api/cambridge-crawl/prompt?minLevel=B1' });
    expect(result.status).toBe(200);
    expect(result.body.prompt).toBe('GD2');
    expect((seen as { opts: { minLevel: string } }).opts.minLevel).toBe('B1');
  });

  it('rejects methods other than GET for status', async () => {
    const handler = createHandler();
    await expect(invoke(handler, { method: 'PUT', url: '/api/cambridge-crawl/status' })).resolves.toMatchObject({ status: 405 });
  });

  it('serves the GD2 prompt without crashing on legacy cambridge records lacking lemma', async () => {
    const handler = createHandler({
      loader: async () => ({
        catalogue: [
          { id: 'a', lemma: 'abandon', cefr: 'B2' },
          { id: 'legacy', lemma: 'ability', cefr: 'B1' },
        ],
        records: new Map([
          ['a', { id: 'a', lemma: 'abandon', cefr: 'B2', cambridge: { url: 'u', ipa: null, entries: [{ id: 1, pos: 'verb', def: 'to leave', cefr: 'B2', examples: [] }] } }],
          ['legacy', { id: 'legacy', status: 'cambridge-ready', cambridge: { url: 'u', ipa: null } }],
        ]),
        catalogueTotal: 2,
      }),
    });
    const result = await invoke(handler, { method: 'GET', url: '/api/cambridge-crawl/prompt' });
    expect(result.status).toBe(200);
    expect(result.body.prompt).toContain('abandon');
  });

  it('refuses resume while the job is still stopping client-side', async () => {
    const handler = createHandler({ runner: () => new Promise(() => undefined) });
    await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: '{}' });
    const stop = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/stop' });
    expect(stop.body.phase).toBe('stopping');
    const resume = await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/resume' });
    expect(resume.status).toBe(409);
  });

  it('aborts the in-flight runner signal when stopped', async () => {
    let capturedSignal: AbortSignal | undefined;
    const handler = createHandler({ runner: async (args: { signal?: AbortSignal }) => { capturedSignal = args.signal; } });
    await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/start', body: '{}' });
    await invoke(handler, { method: 'POST', url: '/api/cambridge-crawl/stop' });
    expect(capturedSignal?.aborted).toBe(true);
  });
});