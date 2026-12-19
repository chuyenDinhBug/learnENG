import { describe, expect, it, vi } from 'vitest';
import { defaultAiProviderConfig } from '../../src/domain/aiConfig';
import { annotateLesson, parseAnnotations, wordTokens } from '../../src/features/ai/wordAnnotation';

const seg = (id: string, text: string) => ({ id, startSeconds: 0, endSeconds: 1, text });
const config = { ...defaultAiProviderConfig(), enabled: true, apiKey: 'k' };

describe('wordAnnotation', () => {
  it('tokenises unique lower-case words with apostrophes', () => {
    expect(wordTokens("Don't stop, stop! It's Main.")).toEqual(["don't", 'stop', "it's", 'main']);
  });

  it('keeps only requested words with a valid pos and short meaning', () => {
    const batch = [{ id: 's1', words: ['means', 'main'] }];
    const reply = JSON.stringify([{ id: 0, words: [
      { w: 'Means', pos: 'danh từ', vi: 'phương tiện' },
      { w: 'main', pos: 'noun phrase', vi: 'chính' },
      { w: 'other', pos: 'danh từ', vi: 'không được hỏi' },
      { w: 'main', pos: 'tính từ', vi: '' },
    ] }, { id: 5, words: [] }]);
    expect(parseAnnotations(reply, batch)).toEqual({ s1: { means: { pos: 'danh từ', vi: 'phương tiện' }, main: { pos: '', vi: 'chính' } } });
  });

  it('throws a friendly error on unreadable replies', () => {
    expect(() => parseAnnotations('nope', [])).toThrow(/định dạng/);
  });

  it('retries once when the first reply is not JSON, then gives up with a friendly error', async () => {
    const good = JSON.stringify([{ id: 0, words: [{ w: 'cat', pos: 'danh từ', vi: 'mèo' }] }]);
    const flaky = vi.fn().mockResolvedValueOnce('sorry, no').mockResolvedValueOnce(good);
    const opts = { needsGloss: async () => true, batchSize: 5 };
    expect(await annotateLesson(config, [seg('a', 'cat')], { ...opts, chat: flaky })).toEqual({ a: { cat: { pos: 'danh từ', vi: 'mèo' } } });
    expect(flaky).toHaveBeenCalledTimes(2);
    const broken = vi.fn().mockResolvedValue('still no');
    await expect(annotateLesson(config, [seg('a', 'cat')], { ...opts, chat: broken })).rejects.toThrow(/định dạng/);
    expect(broken).toHaveBeenCalledTimes(2);
  });

  it('only asks the model about words the library cannot explain, in batches', async () => {
    const chat = vi.fn(async (_c, messages) => {
      const input = JSON.parse(messages[1].content) as Array<{ id: number; words: string[] }>;
      return JSON.stringify(input.map((item) => ({ id: item.id, words: item.words.map((w) => ({ w, pos: 'danh từ', vi: `nghĩa ${w}` })) })));
    });
    const needsGloss = async (word: string) => word !== 'the';
    const progress: number[][] = [];
    const result = await annotateLesson(config, [seg('a', 'The cat'), seg('b', 'The dog'), seg('c', 'the')], {
      needsGloss, chat, batchSize: 2, onProgress: (d, t) => progress.push([d, t]),
    });
    expect(chat).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ a: { cat: { pos: 'danh từ', vi: 'nghĩa cat' } }, b: { dog: { pos: 'danh từ', vi: 'nghĩa dog' } } });
    expect(progress).toEqual([[0, 1], [1, 1]]);
  });

  it('makes no AI call when every word is already known', async () => {
    const chat = vi.fn();
    const result = await annotateLesson(config, [seg('a', 'hello')], { needsGloss: async () => false, chat });
    expect(result).toEqual({});
    expect(chat).not.toHaveBeenCalled();
  });
});
