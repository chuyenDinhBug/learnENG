import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_AI_BASE_URL,
  defaultAiProviderConfig,
  isAiConfigured,
  loadAiConfig,
  normalizeAiConfig,
  normalizeBaseUrl,
  saveAiConfig,
} from '../../src/domain/aiConfig';
import {
  chatCompletion,
  chatCompletionStream,
  listModels,
  testAiConnection,
} from '../../src/features/ai/openAIClient';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key),
  };
}

describe('aiConfig', () => {
  it('provides usable defaults', () => {
    const config = defaultAiProviderConfig();
    expect(config.baseUrl).toBe(DEFAULT_AI_BASE_URL);
    expect(config.enabled).toBe(false);
    expect(config.model).toBe('gpt-4o-mini');
    expect(config.temperature).toBe(0.7);
    expect(config.maxTokens).toBeGreaterThan(0);
  });

  it('normalizes base urls to https and strips trailing slashes', () => {
    expect(normalizeBaseUrl('  https://api.openai.com/v1/  ')).toBe('https://api.openai.com/v1');
    expect(normalizeBaseUrl('localhost:11434/v1')).toBe('https://localhost:11434/v1');
    expect(normalizeBaseUrl('   ')).toBe(DEFAULT_AI_BASE_URL);
  });

  it('clamps temperature and maxTokens and fills missing fields', () => {
    const config = normalizeAiConfig({ baseUrl: 'localhost:11434/v1', temperature: 9, maxTokens: -3 });
    expect(config.temperature).toBe(2);
    expect(config.maxTokens).toBe(1);
    expect(config.model).toBe('gpt-4o-mini');
    expect(config.baseUrl).toBe('https://localhost:11434/v1');
  });

  it('round-trips config through storage', () => {
    const storage = memoryStorage();
    const config = { baseUrl: 'http://127.0.0.1:1234/v1', apiKey: 'secret', model: 'llama-3', enabled: true, temperature: 0.2, maxTokens: 128 };
    saveAiConfig(config, storage);
    expect(loadAiConfig(storage)).toEqual(config);
  });

  it('falls back to defaults for broken stored config', () => {
    const storage = memoryStorage();
    storage.setItem('vocab-study:ai-config', '{not-json');
    expect(loadAiConfig(storage)).toEqual(defaultAiProviderConfig());
  });

  it('treats unsaved local endpoints as ready without a key', () => {
    expect(isAiConfigured({ ...defaultAiProviderConfig(), enabled: true, baseUrl: 'http://127.0.0.1:1234/v1', model: 'llama3' })).toBe(true);
    expect(isAiConfigured({ ...defaultAiProviderConfig(), enabled: true, apiKey: 'sk-test' })).toBe(true);
    expect(isAiConfigured(defaultAiProviderConfig())).toBe(false);
  });
});

describe('openAIClient', () => {
  afterEach(() => vi.unstubAllGlobals());

  const config = { baseUrl: 'https://llm.example/v1', apiKey: 'sk-test', model: 'mistral', enabled: true, temperature: 0.5, maxTokens: 256 };

  it('posts a chat completion and returns the assistant content', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('https://llm.example/v1/chat/completions');
      expect(JSON.parse(String(init?.body))).toMatchObject({ model: 'mistral', stream: false, temperature: 0.5, max_tokens: 256 });
      expect((init?.headers as Record<string, string>)['Authorization']).toBe('Bearer sk-test');
      return new Response(JSON.stringify({ choices: [{ message: { content: 'Xin chào' } }] }), { status: 200 });
    }));
    await expect(chatCompletion(config, [{ role: 'user', content: 'chào' }])).resolves.toBe('Xin chào');
  });

  it('throws a friendly message when the provider rejects the request', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), { status: 401 })));
    await expect(chatCompletion(config, [{ role: 'user', content: 'hi' }])).rejects.toThrow('Invalid API key');
  });

  it('rejects when the response has no usable content', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ choices: [] }), { status: 200 })));
    await expect(chatCompletion(config, [{ role: 'user', content: 'hi' }])).rejects.toThrow('nội dung không hợp lệ');
  });

  it('lists and sorts available models', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      expect(url).toBe('https://llm.example/v1/models');
      return new Response(JSON.stringify({ data: [{ id: 'gpt-3.5' }, { id: 'gpt-4' }, {}] }), { status: 200 });
    }));
    await expect(listModels(config)).resolves.toEqual(['gpt-3.5', 'gpt-4']);
  });

  it('streams deltas and resolves the full reply', async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const part of ['data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n', 'data: {"choices":[{"delta":{"content":"lo"}}]}\n\n', 'data: [DONE]\n\n']) {
          controller.enqueue(encoder.encode(part));
        }
        controller.close();
      },
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status: 200 })));
    const deltas: string[] = [];
    let full = '';
    for await (const delta of chatCompletionStream(config, [{ role: 'user', content: 'hi' }])) {
      deltas.push(delta);
      full += delta;
    }
    expect(deltas).toEqual(['Hel', 'lo']);
    expect(full).toBe('Hello');
  });

  it('tests the connection through a minimal completion', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: ' Kết nối OK. ' } }] }), { status: 200 })));
    await expect(testAiConnection(config)).resolves.toBe('Kết nối OK.');
  });
});