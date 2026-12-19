import { importYoutubeUrl, YoutubeImportError } from './youtube-import-service.mjs';

const maxRequestBytes = 2_048;

class PayloadTooLargeError extends Error {}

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
    if (size > maxRequestBytes) throw new PayloadTooLargeError();
    chunks.push(buffer);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export function youtubeImportPlugin({ importer = importYoutubeUrl } = {}) {
  let active = false;

  return {
    name: 'youtube-import',
    configureServer(server) {
      server.middlewares.use('/api/youtube-import', async (request, response) => {
        if (request.method !== 'POST') {
          sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Chỉ hỗ trợ yêu cầu POST.' } });
          return;
        }

        if (active) {
          sendJson(response, 429, { error: { code: 'IMPORT_BUSY', message: 'Một video khác đang được nhập.' } });
          return;
        }

        active = true;
        try {
          let body;
          try {
            body = await readJsonBody(request);
          } catch (error) {
            if (error instanceof PayloadTooLargeError) {
              sendJson(response, 413, { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Nội dung yêu cầu quá lớn.' } });
            } else {
              sendJson(response, 400, { error: { code: 'INVALID_REQUEST', message: 'Yêu cầu phải chứa JSON hợp lệ.' } });
            }
            return;
          }
          if (typeof body?.url !== 'string') {
            sendJson(response, 400, { error: { code: 'INVALID_REQUEST', message: 'Hãy cung cấp URL video YouTube.' } });
            return;
          }
          sendJson(response, 200, await importer(body.url));
        } catch (error) {
          if (error instanceof YoutubeImportError) {
            sendJson(response, 400, { error: { code: error.code, message: error.message } });
          } else {
            sendJson(response, 502, { error: { code: 'IMPORT_FAILED', message: 'Không thể lấy phụ đề video lúc này.' } });
          }
        } finally {
          active = false;
        }
      });
    },
  };
}
