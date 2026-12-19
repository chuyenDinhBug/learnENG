import { CambridgeLookupError, lookupCambridgeWord } from './cambridge-lookup-service.mjs';

function sendJson(response, statusCode, body) {
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > 1_024) throw new Error('too large');
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function cambridgeLookupPlugin({ browser, lookup = lookupCambridgeWord } = {}) {
  // Lookups run one after another in the shared browser tab, never in parallel.
  let queue = Promise.resolve();
  return {
    name: 'cambridge-lookup',
    configureServer(server) {
      server.middlewares.use('/api/cambridge-lookup', async (request, response) => {
        if (request.method !== 'POST') {
          sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Chỉ hỗ trợ yêu cầu POST.' } });
          return;
        }
        let body;
        try {
          body = await readJsonBody(request);
        } catch {
          sendJson(response, 400, { error: { code: 'INVALID_REQUEST', message: 'Yêu cầu phải chứa JSON hợp lệ.' } });
          return;
        }
        if (typeof body?.word !== 'string' || !body.word.trim()) {
          sendJson(response, 400, { error: { code: 'INVALID_REQUEST', message: 'Thiếu từ cần tra.' } });
          return;
        }
        const run = queue.then(() => lookup(browser, body.word));
        queue = run.catch(() => undefined);
        try {
          sendJson(response, 200, await run);
        } catch (error) {
          if (error instanceof CambridgeLookupError) sendJson(response, 502, { error: { code: error.code, message: error.message } });
          else sendJson(response, 502, { error: { code: 'LOOKUP_FAILED', message: 'Không tra được từ trên Cambridge lúc này.' } });
        }
      });
    },
  };
}
