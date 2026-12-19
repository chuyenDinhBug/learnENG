import { describe, expect, it, vi } from 'vitest';
import { defaultAiProviderConfig } from '../../src/domain/aiConfig';
import { chatWithTokenFallback, correctSubtitles, extractJsonArray, isCosmeticChange, parseCorrections, wordDiff } from '../../src/features/ai/subtitleCorrection';

const seg = (id: string, text: string) => ({ id, startSeconds: 0, endSeconds: 1, text });
const config = { ...defaultAiProviderConfig(), enabled: true, apiKey: 'k' };

describe('subtitleCorrection', () => {
  it('extracts a JSON array from fenced or chatty replies', () => {
    expect(extractJsonArray('```json\n[{"id":0,"text":"a"}]\n```')).toEqual([{ id: 0, text: 'a' }]);
    expect(extractJsonArray('Here you go: [{"id":1,"text":"b"}] done')).toEqual([{ id: 1, text: 'b' }]);
    expect(extractJsonArray('no json')).toBeNull();
    expect(extractJsonArray('[broken')).toBeNull();
  });

  it('keeps only real, plausible changes for known ids', () => {
    const batch = [seg('s1', 'i went to there house'), seg('s2', 'Already fine.'), seg('s3', 'short'), seg('s4', 'keep me please')];
    const reply = JSON.stringify([
      { id: 0, text: 'I went to their house.' },
      { id: 1, text: 'Already  fine.' },
      { id: 2, text: 'This is a completely different and much longer sentence.' },
      { id: 3, text: '' },
      { id: 9, text: 'unknown id' },
      { id: 'x', text: 'bad id type' },
    ]);
    expect(parseCorrections(reply, batch)).toEqual([{ id: 's1', original: 'i went to there house', corrected: 'I went to their house.', cosmetic: false }]);
  });

  it('throws a friendly error when the reply is not JSON', () => {
    expect(() => parseCorrections('sorry I cannot', [seg('a', 'x')])).toThrow(/định dạng/);
  });

  it('batches segments, reports progress and never touches timing', async () => {
    const segments = Array.from({ length: 5 }, (_, i) => seg(`s${i}`, `line ${i} teh end`));
    const chat = vi.fn(async (_c, messages) => {
      const input = JSON.parse(messages[1].content.split('\n').pop()!) as Array<{ id: number; text: string }>;
      return JSON.stringify(input.map((item) => ({ id: item.id, text: item.text.replace('teh', 'the') })));
    });
    const progress: number[][] = [];
    const fixes = await correctSubtitles(config, segments, { batchSize: 2, chat, title: 'T', onProgress: (d, t) => progress.push([d, t]) });
    expect(chat).toHaveBeenCalledTimes(3);
    expect(progress).toEqual([[0, 3], [1, 3], [2, 3], [3, 3]]);
    expect(fixes.map((fix) => fix.id)).toEqual(['s0', 's1', 's2', 's3', 's4']);
    expect(fixes[0].corrected).toBe('line 0 the end');
  });

  it('treats case/punctuation-only edits as cosmetic but apostrophe fixes as real', () => {
    expect(isCosmeticChange('the end', 'The end.')).toBe(true);
    expect(isCosmeticChange('its not fine', "It's not fine")).toBe(false);
    expect(isCosmeticChange('teh end', 'The end')).toBe(false);
  });

  it('builds a word-level diff', () => {
    expect(wordDiff('i went to there house', 'I went to their house')).toEqual([
      { text: 'i', kind: 'del' }, { text: 'I', kind: 'ins' },
      { text: 'went', kind: 'same' }, { text: 'to', kind: 'same' },
      { text: 'there', kind: 'del' }, { text: 'their', kind: 'ins' },
      { text: 'house', kind: 'same' },
    ]);
    expect(wordDiff('a b', 'a b')).toEqual([{ text: 'a', kind: 'same' }, { text: 'b', kind: 'same' }]);
  });

  it('fails with a clear message when the model stalls', async () => {
    const chat = vi.fn((_c, _m, options) => new Promise<string>((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    await expect(correctSubtitles(config, [seg('a', 'x')], { chat, timeoutMs: 20 })).rejects.toThrow(/quá lâu/);
  });

  it('stops without a timeout message when the caller aborts', async () => {
    const controller = new AbortController();
    const chat = vi.fn((_c, _m, options) => new Promise<string>((_resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const run = correctSubtitles(config, [seg('a', 'x')], { chat, signal: controller.signal, timeoutMs: 5000 });
    controller.abort();
    await expect(run).rejects.toThrow('aborted');
  });

  it('finds the real array after a bracketed preface and ignores brackets inside strings', () => {
    expect(extractJsonArray('[note] Fixed: [{"id":0,"text":"a ] b"}] done')).toEqual([{ id: 0, text: 'a ] b' }]);
    expect(extractJsonArray('[1, 2] then [{"id":3}]')).toEqual([{ id: 3 }]);
  });

  it('keeps only the first fix when the model repeats an id', () => {
    const batch = [seg('s1', 'i went to there house')];
    const reply = JSON.stringify([{ id: 0, text: 'I went to their house.' }, { id: 0, text: 'I went to the house.' }]);
    expect(parseCorrections(reply, batch)).toHaveLength(1);
    expect(parseCorrections(reply, batch)[0].corrected).toBe('I went to their house.');
  });

  it('retries with the configured token limit when the provider rejects the larger budget', async () => {
    const chat = vi.fn()
      .mockRejectedValueOnce(new Error('max_tokens is too large: 4096. This model supports at most 2048'))
      .mockResolvedValueOnce('ok');
    const small = { ...config, maxTokens: 512 };
    await expect(chatWithTokenFallback(chat, small, [], { maxTokens: 4096 })).resolves.toBe('ok');
    expect(chat.mock.calls[1][2].maxTokens).toBe(512);
    const other = vi.fn().mockRejectedValue(new Error('401 unauthorized'));
    await expect(chatWithTokenFallback(other, small, [], { maxTokens: 4096 })).rejects.toThrow('401');
    expect(other).toHaveBeenCalledTimes(1);
  });
});
