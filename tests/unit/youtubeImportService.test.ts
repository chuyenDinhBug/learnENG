import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  clampSegmentsToDuration,
  importYoutubeUrl,
  parseYoutubeUrl,
  selectEnglishCaption,
} from '../../scripts/youtube-import-service.mjs';

const manualVttFixture = `WEBVTT

00:00:01.000 --> 00:00:03.000
Good morning.`;

const rollingAutoVttFixture = `WEBVTT

00:00:01.000 --> 00:00:03.000
good<00:00:01.500><c> morning</c>

00:00:03.000 --> 00:00:03.010
good morning`;

const longManualVttFixture = `WEBVTT

00:00:01.000 --> 00:00:03.000
One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.`;

const oneMillisecondLongManualVttFixture = `WEBVTT

00:00:01.000 --> 00:00:01.001
One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.`;

const cassandraOpeningVttFixture = `WEBVTT

00:00:07.003 --> 00:00:11.716
Troy’s princess, Cassandra, wasn’t cruel
to her soon-to-be sister-in-law,

00:00:11.716 --> 00:00:14.594
the legendary beauty Helen, out of spite.`;

const longAutomaticWordTimedVttFixture = `WEBVTT

00:00:01.000 --> 00:00:12.000
one<00:00:01.500><c> two</c><00:00:02.000><c> three</c><00:00:02.500><c> four</c><00:00:03.000><c> five</c><00:00:03.500><c> six</c><00:00:04.000><c> seven</c><00:00:04.500><c> eight</c><00:00:05.000><c> nine</c><00:00:05.500><c> ten</c><00:00:06.000><c> eleven</c><00:00:06.500><c> twelve</c><00:00:07.000><c> thirteen</c><00:00:07.500><c> fourteen</c><00:00:08.000><c> fifteen</c><00:00:08.500><c> sixteen</c><00:00:09.000><c> seventeen</c><00:00:09.500><c> eighteen</c><00:00:10.000><c> nineteen</c><00:00:10.500><c> twenty</c>`;

const metadataFixture = {
  title: 'Fixture talk',
  channel: 'Fixture channel',
  duration: 42.125,
  thumbnail: 'https://images.example/fixture.jpg',
  subtitles: { en: [{ ext: 'vtt', url: 'https://caption/manual' }] },
  automatic_captions: { en: [{ ext: 'vtt', url: 'https://caption/auto' }] },
};

const importWith = (metadata: object, fetchText = async () => manualVttFixture) =>
  importYoutubeUrl('https://youtu.be/iG9CE55wbtY', {
    runYtDlp: async () => JSON.stringify(metadata),
    fetchText,
  });

describe('YouTube import URL and caption selection', () => {
  it('canonicalizes supported YouTube URLs', () => {
    expect(parseYoutubeUrl('https://youtu.be/iG9CE55wbtY?t=20')).toEqual({
      videoId: 'iG9CE55wbtY',
      canonicalUrl: 'https://www.youtube.com/watch?v=iG9CE55wbtY',
    });
  });

  it('rejects unsupported hosts and invalid video IDs', () => {
    for (const value of [
      'https://example.com/watch?v=iG9CE55wbtY',
      'https://www.youtube.com/watch?v=too-short',
    ]) {
      expect(() => parseYoutubeUrl(value)).toThrow('Hãy dán một URL video YouTube hợp lệ.');
      try {
        parseYoutubeUrl(value);
      } catch (error) {
        expect(error).toMatchObject({
        code: 'INVALID_URL',
        message: 'Hãy dán một URL video YouTube hợp lệ.',
        });
      }
    }
  });

  it('prefers manual English WebVTT over automatic captions', () => {
    expect(selectEnglishCaption({
      subtitles: { en: [{ ext: 'vtt', url: 'https://caption/manual' }] },
      automatic_captions: { en: [{ ext: 'vtt', url: 'https://caption/auto' }] },
    })).toMatchObject({ kind: 'manual', language: 'en', url: 'https://caption/manual' });
  });

  it('uses the alphabetically first manual regional English WebVTT caption', () => {
    expect(selectEnglishCaption({
      subtitles: {
        'en-US': [{ ext: 'vtt', url: 'https://caption/us' }],
        'en-AU': [{ ext: 'vtt', url: 'https://caption/au' }],
      },
      automatic_captions: { en: [{ ext: 'vtt', url: 'https://caption/auto' }] },
    })).toMatchObject({ kind: 'manual', language: 'en-AU', url: 'https://caption/au' });
  });
});

describe('YouTube import orchestration', () => {
  it('builds a browser-safe lesson from manual English captions', async () => {
    const result = await importWith(metadataFixture);

    expect(result).toMatchObject({
      durationSeconds: 42.125,
      thumbnail: 'https://images.example/fixture.jpg',
      caption: { kind: 'manual', language: 'en' },
    });
    expect(result.lesson).toMatchObject({
      id: 'youtube-iG9CE55wbtY',
      source: 'youtube-import',
      youtubeId: 'iG9CE55wbtY',
      title: 'Fixture talk',
      speaker: 'Fixture channel',
      level: 'Tự chọn',
      sourceUrl: 'https://www.youtube.com/watch?v=iG9CE55wbtY',
    });
    expect(result.lesson.segments[0]).toEqual({
      id: 'segment-1', startSeconds: 1, endSeconds: 3, text: 'Good morning.',
    });
  });

  it('preserves real manual cue boundaries instead of inventing proportional timestamps', async () => {
    const result = await importWith(metadataFixture, async () => cassandraOpeningVttFixture);

    expect(result.lesson.segments).toEqual([
      {
        id: 'segment-1',
        startSeconds: 7.003,
        endSeconds: 11.716,
        text: 'Troy’s princess, Cassandra, wasn’t cruel to her soon-to-be sister-in-law,',
      },
      {
        id: 'segment-2',
        startSeconds: 11.716,
        endSeconds: 14.594,
        text: 'the legendary beauty Helen, out of spite.',
      },
    ]);
  });

  it('combines manual text with distinct automatic word timings when they align', async () => {
    const result = await importWith(metadataFixture, async (url: string) =>
      url === 'https://caption/auto' ? longAutomaticWordTimedVttFixture : longManualVttFixture);

    expect(result.lesson.segments).toEqual([
      {
        id: 'segment-1', startSeconds: 1, endSeconds: 5.96,
        text: 'One two three four five six seven eight nine ten',
      },
      {
        id: 'segment-2', startSeconds: 6, endSeconds: 11.35,
        text: 'eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.',
      },
    ]);
  });

  it('uses rolling automatic captions when manual English captions are unavailable', async () => {
    const result = await importWith({
      ...metadataFixture,
      subtitles: {},
      automatic_captions: { 'en-US': [{ ext: 'vtt', url: 'https://caption/auto' }] },
    }, async () => rollingAutoVttFixture);

    expect(result.caption).toMatchObject({ kind: 'automatic', language: 'en-US' });
    expect(result.lesson.segments).toEqual([
      { id: 'segment-1', startSeconds: 1, endSeconds: 2.35, text: 'Good morning.' },
    ]);
  });

  it('keeps a long manual cue intact when no real internal timing exists', async () => {
    const result = await importWith(metadataFixture, async () => longManualVttFixture);

    expect(result.lesson.segments).toEqual([
      {
        id: 'segment-1', startSeconds: 1, endSeconds: 3,
        text: 'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.',
      },
    ]);
  });

  it('does not invent a boundary inside a one-millisecond manual cue', async () => {
    const result = await importWith(metadataFixture, async () => oneMillisecondLongManualVttFixture);

    expect(result.lesson.segments).toEqual([
      {
        id: 'segment-1', startSeconds: 1, endSeconds: 1.001,
        text: 'One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.',
      },
    ]);
  });

  it('rejects videos longer than one hour', async () => {
    await expect(importWith({ ...metadataFixture, duration: 3600.001 })).rejects.toMatchObject({
      code: 'VIDEO_TOO_LONG',
    });
  });

  it('reports unavailable English captions', async () => {
    await expect(importWith({ ...metadataFixture, subtitles: {}, automatic_captions: {} })).rejects.toMatchObject({
      code: 'NO_ENGLISH_CAPTIONS',
    });
  });

  it('rejects an empty caption document', async () => {
    await expect(importWith(metadataFixture, async () => '')).rejects.toMatchObject({
      code: 'INVALID_CAPTIONS',
    });
  });

  it('rejects an invalid caption document', async () => {
    await expect(importWith(metadataFixture, async () => 'not a WebVTT document')).rejects.toMatchObject({
      code: 'INVALID_CAPTIONS',
    });
  });

  it('reports when yt-dlp is not installed', async () => {
    const missingExecutable = Object.assign(new Error('spawn yt-dlp ENOENT'), { code: 'ENOENT' });

    await expect(importYoutubeUrl('https://youtu.be/iG9CE55wbtY', {
      runYtDlp: async () => { throw missingExecutable; },
      fetchText: async () => manualVttFixture,
    })).rejects.toMatchObject({ code: 'YT_DLP_MISSING' });
  });

  it('uses yt-dlp with the fixed metadata-only argument list', async () => {
    const calls: unknown[][] = [];

    await importYoutubeUrl('https://youtu.be/iG9CE55wbtY', {
      execFile: async (...args: unknown[]) => {
        calls.push(args);
        return { stdout: JSON.stringify(metadataFixture) };
      },
      fetchText: async () => manualVttFixture,
    });

    expect(calls).toEqual([[
      process.env.YT_DLP_PATH || 'yt-dlp',
      [
        '--dump-single-json', '--skip-download', '--no-playlist', '--no-warnings', '--',
        'https://www.youtube.com/watch?v=iG9CE55wbtY',
      ],
      { timeout: 45_000, maxBuffer: 2 * 1024 * 1024 },
    ]]);
  });

  it('removes the request-scoped temporary directory after a successful import', async () => {
    const requestDirectory = await mkdtemp(join(tmpdir(), 'youtube-import-test-'));
    try {
      await importYoutubeUrl('https://youtu.be/iG9CE55wbtY', {
        runYtDlp: async () => JSON.stringify(metadataFixture),
        fetchText: async () => manualVttFixture,
        createTempDirectory: async () => requestDirectory,
        removeTempDirectory: async (directory: string) => rm(directory, { recursive: true, force: true }),
      });

      await expect(access(requestDirectory)).rejects.toThrow();
    } finally {
      await rm(requestDirectory, { recursive: true, force: true });
    }
  });

  it('maps temporary-directory creation failures without leaking local paths', async () => {
    const localPath = '/private/tmp/vocab-youtube-import-sensitive';

    await expect(importYoutubeUrl('https://youtu.be/iG9CE55wbtY', {
      runYtDlp: async () => JSON.stringify(metadataFixture),
      fetchText: async () => manualVttFixture,
      createTempDirectory: async () => { throw new Error(`Could not create ${localPath}`); },
    })).rejects.toMatchObject({
      code: 'IMPORT_FAILED',
      message: 'Không thể nhập video YouTube này.',
    });
  });

  it('maps temporary-directory cleanup failures without leaking local paths', async () => {
    const requestDirectory = await mkdtemp(join(tmpdir(), 'youtube-import-test-'));
    const localPath = '/private/tmp/vocab-youtube-import-sensitive';
    try {
      await expect(importYoutubeUrl('https://youtu.be/iG9CE55wbtY', {
        runYtDlp: async () => JSON.stringify(metadataFixture),
        fetchText: async () => manualVttFixture,
        createTempDirectory: async () => requestDirectory,
        removeTempDirectory: async () => { throw new Error(`Could not remove ${localPath}`); },
      })).rejects.toMatchObject({
        code: 'IMPORT_FAILED',
        message: 'Không thể nhập video YouTube này.',
      });
    } finally {
      await rm(requestDirectory, { recursive: true, force: true });
    }
  });
});

describe('clampSegmentsToDuration', () => {
  const seg = (id: string, startSeconds: number, endSeconds: number) => ({ id, startSeconds, endSeconds, text: id });

  it('keeps segments inside the video untouched', () => {
    const segments = [seg('a', 0, 2), seg('b', 2, 5)];
    expect(clampSegmentsToDuration(segments, 5)).toEqual(segments);
  });

  it('cuts a segment that runs past the end and drops ones that start at or after it', () => {
    const result = clampSegmentsToDuration([seg('a', 0, 2), seg('b', 2, 6.4), seg('c', 6.4, 9), seg('d', 9.9, 12)], 6);
    expect(result.map((s) => [s.id, s.endSeconds])).toEqual([['a', 2], ['b', 6]]);
  });

  it('drops a sliver shorter than the minimum length instead of keeping a near-empty segment', () => {
    expect(clampSegmentsToDuration([seg('a', 0, 2), seg('b', 5.9, 7)], 6).map((s) => s.id)).toEqual(['a']);
  });
});
