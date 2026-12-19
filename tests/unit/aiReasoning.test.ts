import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultAiProviderConfig } from '../../src/domain/aiConfig';
import { chatCompletion } from '../../src/features/ai/openAIClient';

const reply = () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 });

describe('reasoning effort option', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is sent only to OpenRouter', async () => {
    const fetchMock = vi.fn(async () => reply());
    vi.stubGlobal('fetch', fetchMock);
    await chatCompletion({ ...defaultAiProviderConfig(), baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'k' }, [], { reasoningEffort: 'low' });
    await chatCompletion({ ...defaultAiProviderConfig(), baseUrl: 'https://api.openai.com/v1', apiKey: 'k' }, [], { reasoningEffort: 'low' });
    await chatCompletion({ ...defaultAiProviderConfig(), baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'k' }, []);
    const bodies = fetchMock.mock.calls.map((call) => JSON.parse((call as unknown as [string, { body: string }])[1].body));
    expect(bodies[0].reasoning).toEqual({ effort: 'low' });
    expect(bodies[1].reasoning).toBeUndefined();
    expect(bodies[2].reasoning).toBeUndefined();
  });
});
