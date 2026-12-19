import { describe, expect, it, vi } from 'vitest';
import { defaultAiProviderConfig } from '../../src/domain/aiConfig';
import { parseTranslations, translateSegments } from '../../src/features/ai/subtitleTranslation';

const seg = (id: string, text: string, start = 0) => ({ id, startSeconds: start, endSeconds: start + 2, text });
const config = { ...defaultAiProviderConfig(), enabled: true, apiKey: 'k' };

describe('subtitleTranslation', () => {
  it('maps replies to cues that keep segment ids and timing, skipping bad entries', () => {
    const batch = [seg('a', 'Hello', 0), seg('b', 'World', 3)];
    const reply = JSON.stringify([
      { id: 1, vi: '  Thế   giới ' },
      { id: 0, vi: 'Xin chào' },
      { id: 0, vi: 'trùng' },
      { id: 7, vi: 'ngoài phạm vi' },
      { id: 1, vi: '' },
      { id: 'x', vi: 'sai kiểu' },
    ]);
    expect(parseTranslations(reply, batch)).toEqual([
      { segmentId: 'a', startSeconds: 0, endSeconds: 2, text: 'Xin chào' },
      { segmentId: 'b', startSeconds: 3, endSeconds: 5, text: 'Thế giới' },
    ]);
  });

  it('throws a friendly error for unreadable replies', () => {
    expect(() => parseTranslations('xin lỗi', [seg('a', 'x')])).toThrow(/định dạng/);
  });

  it('translates in batches and reports progress', async () => {
    const segments = [seg('a', 'one'), seg('b', 'two'), seg('c', 'three')];
    const chat = vi.fn(async (_c, messages) => {
      const input = JSON.parse(messages[1].content.split('\n').pop()!) as Array<{ id: number; text: string }>;
      return JSON.stringify(input.map((item) => ({ id: item.id, vi: `vi:${item.text}` })));
    });
    const progress: number[][] = [];
    const cues = await translateSegments(config, segments, { chat, batchSize: 2, title: 'T', onProgress: (d, t) => progress.push([d, t]) });
    expect(chat).toHaveBeenCalledTimes(2);
    expect(cues.map((cue) => [cue.segmentId, cue.text])).toEqual([['a', 'vi:one'], ['b', 'vi:two'], ['c', 'vi:three']]);
    expect(progress).toEqual([[0, 2], [1, 2], [2, 2]]);
  });
});
