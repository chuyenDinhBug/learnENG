import type { ChatFn } from './subtitleCorrection';

type ErrorBody = { error?: { message?: unknown } };

// A ChatFn that sends the prompt to the local dev server, which pastes it into ChatGPT's web app in the user's own
// signed-in Chrome profile and returns the reply. Works in `npm run dev` only.
export const chatGptWebChat: ChatFn = async (_config, messages, options = {}) => {
  const prompt = messages.map((message) => message.content).join('\n\n');
  let response: Response;
  try {
    response = await fetch('/api/chatgpt-web', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt }),
      signal: options.signal,
    });
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === 'AbortError') throw reason;
    throw new Error('Không kết nối được máy chủ dev. Tính năng ChatGPT web chỉ chạy khi mở app bằng npm run dev.');
  }
  const body = (await response.json().catch(() => ({}))) as ErrorBody & { text?: unknown };
  if (!response.ok) {
    const message = typeof body.error?.message === 'string' ? body.error.message : 'Không lấy được kết quả từ ChatGPT.';
    throw new Error(message);
  }
  if (typeof body.text !== 'string' || !body.text) throw new Error('ChatGPT không trả về nội dung.');
  return body.text;
};
