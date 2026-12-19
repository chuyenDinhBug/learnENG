import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { YoutubeImportError } from '../../scripts/youtube-import-service.mjs';
import { youtubeImportPlugin } from '../../scripts/youtube-import-vite-plugin.mjs';

type Middleware = (request: Readable & { method?: string }, response: FakeResponse) => Promise<void>;

class FakeResponse {
  statusCode = 200;
  headers = new Map<string, string>();
  body = '';

  setHeader(name: string, value: string) {
    this.headers.set(name.toLowerCase(), value);
  }

  end(body = '') {
    this.body = body;
  }
}

function createHandler(importer: (url: string) => Promise<unknown>) {
  let registeredPath = '';
  let handler: Middleware | undefined;
  youtubeImportPlugin({ importer }).configureServer({
    middlewares: {
      use(path: string, middleware: Middleware) {
        registeredPath = path;
        handler = middleware;
      },
    },
  });
  expect(registeredPath).toBe('/api/youtube-import');
  if (!handler) throw new Error('Expected YouTube import middleware to be registered.');
  return handler;
}

async function invoke(handler: Middleware, { method = 'POST', body = '' }: { method?: string; body?: string } = {}) {
  const response = new FakeResponse();
  await handler(Object.assign(Readable.from(body), { method }), response);
  return { status: response.statusCode, body: response.body ? JSON.parse(response.body) : undefined, headers: response.headers };
}

const postJson = (handler: Middleware, body: unknown) => invoke(handler, { body: JSON.stringify(body) });

describe('YouTube import Vite plugin', () => {
  it('registers a POST endpoint that returns the injected import preview', async () => {
    const handler = createHandler(async () => ({ lesson: { youtubeId: 'iG9CE55wbtY' } }));

    await expect(postJson(handler, { url: 'https://youtu.be/iG9CE55wbtY' })).resolves.toMatchObject({
      status: 200,
      body: { lesson: { youtubeId: 'iG9CE55wbtY' } },
      headers: new Map([['content-type', 'application/json; charset=utf-8']]),
    });
  });

  it('rejects requests without a string URL', async () => {
    const handler = createHandler(async () => ({}));

    await expect(postJson(handler, {})).resolves.toMatchObject({ status: 400 });
    await expect(postJson(handler, { url: 42 })).resolves.toMatchObject({ status: 400 });
  });

  it('rejects methods other than POST', async () => {
    const handler = createHandler(async () => ({}));

    await expect(invoke(handler, { method: 'GET' })).resolves.toMatchObject({ status: 405 });
  });

  it('rejects request bodies over 2 KiB', async () => {
    const handler = createHandler(async () => ({}));

    await expect(invoke(handler, { body: 'x'.repeat(2_049) })).resolves.toMatchObject({ status: 413 });
  });

  it('allows only one import at a time and releases the guard after completion', async () => {
    let resolveImport: (value: { lesson: { youtubeId: string } }) => void = () => undefined;
    let signalStarted: () => void = () => undefined;
    const importerStarted = new Promise<void>((resolve) => { signalStarted = resolve; });
    let imports = 0;
    const handler = createHandler(() => {
      imports += 1;
      if (imports > 1) return Promise.resolve({ lesson: { youtubeId: 'iG9CE55wbtY' } });
      return new Promise((resolve) => {
        resolveImport = resolve;
        signalStarted();
      });
    });
    const first = postJson(handler, { url: 'https://youtu.be/iG9CE55wbtY' });
    await importerStarted;

    await expect(postJson(handler, { url: 'https://youtu.be/iG9CE55wbtY' })).resolves.toMatchObject({
      status: 429,
      body: { error: { code: 'IMPORT_BUSY' } },
    });
    resolveImport({ lesson: { youtubeId: 'iG9CE55wbtY' } });
    await expect(first).resolves.toMatchObject({ status: 200 });
    await expect(postJson(handler, { url: 'https://youtu.be/iG9CE55wbtY' })).resolves.toMatchObject({ status: 200 });
  });

  it('preserves public errors from the importer', async () => {
    const handler = createHandler(async () => {
      throw new YoutubeImportError('NO_ENGLISH_CAPTIONS', 'Video không có phụ đề tiếng Anh.');
    });

    await expect(postJson(handler, { url: 'https://youtu.be/iG9CE55wbtY' })).resolves.toMatchObject({
      status: 400,
      body: { error: { code: 'NO_ENGLISH_CAPTIONS', message: 'Video không có phụ đề tiếng Anh.' } },
    });
  });

  it('sanitizes unexpected importer failures', async () => {
    const handler = createHandler(async () => { throw new Error('/private/tmp/private-details'); });

    await expect(postJson(handler, { url: 'https://youtu.be/iG9CE55wbtY' })).resolves.toMatchObject({
      status: 502,
      body: { error: { code: 'IMPORT_FAILED', message: 'Không thể lấy phụ đề video lúc này.' } },
    });
  });

  it('releases the one-at-a-time guard after an importer failure', async () => {
    let attempts = 0;
    const handler = createHandler(async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('transient failure');
      return { lesson: { youtubeId: 'iG9CE55wbtY' } };
    });

    await expect(postJson(handler, { url: 'https://youtu.be/iG9CE55wbtY' })).resolves.toMatchObject({
      status: 502,
      body: { error: { code: 'IMPORT_FAILED' } },
    });
    await expect(postJson(handler, { url: 'https://youtu.be/iG9CE55wbtY' })).resolves.toMatchObject({
      status: 200,
      body: { lesson: { youtubeId: 'iG9CE55wbtY' } },
    });
  });
});
