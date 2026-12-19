import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestYoutubeImport } from '../../src/features/dictation/youtubeImportClient';

const fallbackMessage = 'Không thể lấy phụ đề video lúc này.';

const previewFixture = {
  lesson: {
    id: 'youtube-iG9CE55wbtY',
    source: 'youtube-import',
    title: 'Fixture talk',
    speaker: 'Fixture channel',
    level: 'Tự chọn',
    youtubeId: 'iG9CE55wbtY',
    sourceUrl: 'https://youtu.be/iG9CE55wbtY',
    segments: [{ id: 'segment-1', startSeconds: 1, endSeconds: 4, text: 'Fixture sentence.' }],
  },
  durationSeconds: 48,
  thumbnail: 'https://images.example/fixture.jpg',
  caption: { kind: 'manual', language: 'en' },
};

const responseWith = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;

afterEach(() => vi.unstubAllGlobals());

describe('requestYoutubeImport', () => {
  it.each(['id', 'source', 'title', 'level', 'youtubeId'] as const)('rejects a successful payload with a missing lesson %s', async (property) => {
    const lesson = { ...previewFixture.lesson } as Record<string, unknown>;
    delete lesson[property];
    const fetchMock = vi.fn().mockResolvedValue(responseWith({ ...previewFixture, lesson }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(requestYoutubeImport('https://youtu.be/iG9CE55wbtY')).rejects.toThrow(fallbackMessage);
  });

  it('maps transport failures to the safe public message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network socket unavailable')));

    await expect(requestYoutubeImport('https://youtu.be/iG9CE55wbtY')).rejects.toThrow(fallbackMessage);
  });
});
