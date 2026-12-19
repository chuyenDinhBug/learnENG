import { ChatGptWebError, createChatGptWebDriver } from './chatgpt-web-driver.mjs';

const maxRequestBytes = 200_000;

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

export function chatGptWebPlugin({ driver = createChatGptWebDriver() } = {}) {
  // Only one conversation at a time. A newer request replaces an older one, so an abandoned attempt (for example one
  // still waiting on a sign-in page) never blocks the next try.
  let current;

  return {
    name: 'chatgpt-web',
    configureServer(server) {
      server.httpServer?.once('close', () => { void driver.close(); });
      server.middlewares.use('/api/chatgpt-web', async (request, response) => {
        if (request.method !== 'POST') {
          sendJson(response, 405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'Chỉ hỗ trợ yêu cầu POST.' } });
          return;
        }
        if (current) {
          current.abort.abort();
          await current.done;
        }
        const abort = new AbortController();
        let finish;
        const mine = { abort, done: new Promise((resolve) => { finish = resolve; }) };
        current = mine;
        response.on('close', () => { if (!response.writableEnded) abort.abort(); });
        try {
          let body;
          try {
            body = await readJsonBody(request);
          } catch (error) {
            const tooLarge = error instanceof PayloadTooLargeError;
            sendJson(response, tooLarge ? 413 : 400, { error: { code: tooLarge ? 'PAYLOAD_TOO_LARGE' : 'INVALID_REQUEST', message: tooLarge ? 'Nội dung quá lớn.' : 'Yêu cầu phải chứa JSON hợp lệ.' } });
            return;
          }
          if (typeof body?.prompt !== 'string' || !body.prompt.trim()) {
            sendJson(response, 400, { error: { code: 'INVALID_REQUEST', message: 'Thiếu nội dung prompt.' } });
            return;
          }
          const text = await driver.ask(body.prompt, { signal: abort.signal });
          if (abort.signal.aborted) {
            sendJson(response, 409, { error: { code: 'ABORTED', message: 'Yêu cầu đã bị thay bằng yêu cầu mới.' } });
            return;
          }
          sendJson(response, 200, { text });
        } catch (error) {
          if (error instanceof ChatGptWebError) {
            sendJson(response, error.code === 'LOGIN_REQUIRED' ? 401 : 502, { error: { code: error.code, message: error.message } });
          } else {
            sendJson(response, 502, { error: { code: 'CHATGPT_FAILED', message: 'Không lấy được kết quả từ ChatGPT.' } });
          }
        } finally {
          if (current === mine) current = undefined;
          finish();
        }
      });
    },
  };
}
