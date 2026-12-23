import http from 'node:http';
import { importYoutubeUrl, YoutubeImportError } from './scripts/youtube-import-service.mjs';

const PORT = Number(process.env.PORT || 3001);
const MAX_BODY_BYTES = 2_048;
const ALLOWED_ORIGINS = (process.env.CORS_ORIGIN || '*')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

let importActive = false;

function resolveCorsOrigin(requestOrigin) {
  if (ALLOWED_ORIGINS.includes('*')) return '*';
  if (requestOrigin && ALLOWED_ORIGINS.includes(requestOrigin)) return requestOrigin;
  return ALLOWED_ORIGINS[0] || '*';
}

function setCorsHeaders(request, response) {
  response.setHeader('Access-Control-Allow-Origin', resolveCorsOrigin(request.headers.origin));
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  response.setHeader('Vary', 'Origin');
}

function sendJson(request, response, statusCode, body) {
  setCorsHeaders(request, response);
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
    if (size > MAX_BODY_BYTES) {
      const error = new Error('PAYLOAD_TOO_LARGE');
      error.code = 'PAYLOAD_TOO_LARGE';
      throw error;
    }
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url || '/', `http://localhost:${PORT}`);

  if (request.method === 'OPTIONS') {
    setCorsHeaders(request, response);
    response.statusCode = 204;
    response.end();
    return;
  }

  if (url.pathname === '/' || url.pathname === '/health') {
    sendJson(request, response, 200, { ok: true, service: 'vocab-study-backend' });
    return;
  }

  if (url.pathname === '/api/youtube-import') {
    if (request.method !== 'POST') {
      sendJson(request, response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Chỉ hỗ trợ yêu cầu POST.' } });
      return;
    }
    if (importActive) {
      sendJson(request, response, 429, { error: { code: 'IMPORT_BUSY', message: 'Một video khác đang được nhập.' } });
      return;
    }
    importActive = true;
    try {
      let body;
      try {
        body = await readJsonBody(request);
      } catch (error) {
        if (error?.code === 'PAYLOAD_TOO_LARGE') {
          sendJson(request, response, 413, { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Nội dung yêu cầu quá lớn.' } });
        } else {
          sendJson(request, response, 400, { error: { code: 'INVALID_REQUEST', message: 'Yêu cầu phải chứa JSON hợp lệ.' } });
        }
        return;
      }
      if (typeof body?.url !== 'string') {
        sendJson(request, response, 400, { error: { code: 'INVALID_REQUEST', message: 'Hãy cung cấp URL video YouTube.' } });
        return;
      }
      const result = await importYoutubeUrl(body.url);
      sendJson(request, response, 200, result);
    } catch (error) {
      if (error instanceof YoutubeImportError) {
        sendJson(request, response, 400, { error: { code: error.code, message: error.message } });
      } else {
        sendJson(request, response, 502, { error: { code: 'IMPORT_FAILED', message: 'Không thể lấy phụ đề video lúc này.' } });
      }
    } finally {
      importActive = false;
    }
    return;
  }

  if (url.pathname === '/api/image-search') {
    if (request.method !== 'GET') {
      sendJson(request, response, 405, { error: 'METHOD_NOT_ALLOWED' });
      return;
    }
    const query = url.searchParams.get('q')?.trim();
    const apiKey = process.env.UNSPLASH_ACCESS_KEY?.trim();
    if (!query || !apiKey) {
      sendJson(request, response, 400, { error: 'Thiếu từ khoá hoặc UNSPLASH_ACCESS_KEY.' });
      return;
    }
    try {
      const upstream = await fetch(
        `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&page=1&per_page=24&content_filter=high`,
        { headers: { Authorization: `Client-ID ${apiKey}`, 'Accept-Version': 'v1' } },
      );
      const body = await upstream.text();
      setCorsHeaders(request, response);
      response.statusCode = upstream.status;
      response.setHeader('Content-Type', 'application/json; charset=utf-8');
      response.end(body);
    } catch {
      sendJson(request, response, 502, { error: 'Image search unavailable.' });
    }
    return;
  }

  sendJson(request, response, 404, { error: 'NOT_FOUND' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Vocab Study backend listening on port ${PORT}`);
});
