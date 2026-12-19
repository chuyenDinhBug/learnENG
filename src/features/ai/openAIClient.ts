import { type AiProviderConfig } from '../../domain/aiConfig';

export type ChatRole = 'system' | 'user' | 'assistant';
export type ChatMessage = { role: ChatRole; content: string };
export type ChatOptions = { temperature?: number; maxTokens?: number; signal?: AbortSignal; reasoningEffort?: 'low' };

type ErrorPayload = { error?: { message?: unknown } };

function endpoint(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${path}`;
}

// OpenRouter routes to reasoning models that can spend 30+ seconds thinking about a simple extraction task. Other
// OpenAI-compatible APIs may reject the unknown field, so it is only sent to OpenRouter.
function reasoningField(config: AiProviderConfig, options: ChatOptions): { reasoning?: { effort: 'low' } } {
  return options.reasoningEffort && /(^|\/\/)([^/]*\.)?openrouter\.ai(\/|$)/i.test(config.baseUrl) ? { reasoning: { effort: options.reasoningEffort } } : {};
}

function headersFor(config: AiProviderConfig): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const apiKey = config.apiKey?.trim();
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json() as ErrorPayload;
    if (typeof body.error?.message === 'string' && body.error.message.trim()) return body.error.message.trim();
  } catch { /* Non-JSON upstream error body is fine. */ }
  return `AI service trả về lỗi ${response.status}.`;
}

function contentFrom(payload: unknown): string {
  const content = (payload as { choices?: Array<{ message?: { content?: unknown } }> })?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('AI trả về nội dung không hợp lệ.');
  return content;
}

export async function chatCompletion(
  config: AiProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions = {},
): Promise<string> {
  const response = await fetch(endpoint(config.baseUrl, '/chat/completions'), {
    method: 'POST',
    headers: headersFor(config),
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: options.temperature ?? config.temperature,
      max_tokens: options.maxTokens ?? config.maxTokens,
      stream: false,
      ...reasoningField(config, options),
    }),
    signal: options.signal,
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  return contentFrom(await response.json());
}

function deltaFrom(payload: unknown): string {
  const delta = (payload as { choices?: Array<{ delta?: { content?: unknown } }> })?.choices?.[0]?.delta?.content;
  return typeof delta === 'string' ? delta : '';
}

export async function* chatCompletionStream(
  config: AiProviderConfig,
  messages: ChatMessage[],
  options: ChatOptions = {},
): AsyncGenerator<string, string, void> {
  const response = await fetch(endpoint(config.baseUrl, '/chat/completions'), {
    method: 'POST',
    headers: headersFor(config),
    body: JSON.stringify({
      model: config.model,
      messages,
      temperature: options.temperature ?? config.temperature,
      max_tokens: options.maxTokens ?? config.maxTokens,
      stream: true,
    }),
    signal: options.signal,
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Trình duyệt không hỗ trợ đọc luồng phản hồi.');
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const data = trimmed.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      try {
        const delta = deltaFrom(JSON.parse(data) as unknown);
        if (delta) { full += delta; yield delta; }
      } catch { /* Keep-alive or comment SSE lines are ignored. */ }
    }
  }
  return full;
}

export async function listModels(config: AiProviderConfig): Promise<string[]> {
  const response = await fetch(endpoint(config.baseUrl, '/models'), { headers: headersFor(config) });
  if (!response.ok) throw new Error(await errorMessage(response));
  const payload = await response.json() as { data?: Array<{ id?: unknown }> };
  const models = (payload.data ?? [])
    .map(item => (typeof item.id === 'string' ? item.id : ''))
    .filter(Boolean)
    .sort();
  return models;
}

export async function testAiConnection(config: AiProviderConfig): Promise<string> {
  const reply = await chatCompletion(config, [
    { role: 'system', content: 'Bạn là một trợ lý AI đang được kiểm tra kết nối. Phản hồi thật ngắn gọn bằng tiếng Việt.' },
    { role: 'user', content: 'Bạn chỉ cần trả lời: Kết nối OK.' },
  ], { maxTokens: 512 });
  return reply.trim();
}