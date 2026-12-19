import { describe, expect, it } from 'vitest';
import { parseTimedTranscript } from '../../src/features/dictation/transcriptImport';

describe('parseTimedTranscript', () => {
  it('cleans HTML entities and drops non-speech markers from vtt captions', () => {
    const segments = parseTimedTranscript(`WEBVTT

00:00:01.000 --> 00:00:03.000
Good &gt; morning everyone

00:00:03.000 --> 00:00:04.000
[Laughter]

00:00:04.000 --> 00:00:06.000
Thanks for watching`, 'vtt');

    expect(segments).toEqual([
      { id: 'segment-1', startSeconds: 1, endSeconds: 3, text: 'Good morning everyone' },
      { id: 'segment-3', startSeconds: 4, endSeconds: 6, text: 'Thanks for watching' },
    ]);
  });

  it('cleans timestamped transcript lines', () => {
    const segments = parseTimedTranscript(
      '[00:00 - 00:03] [Music] Hello there\n[00:03 - 00:06] [Applause]',
      'timestamped',
    );
    expect(segments).toEqual([
      { id: 'segment-1', startSeconds: 0, endSeconds: 3, text: 'Hello there' },
    ]);
  });

  it('rejects a transcript whose captions are all non-speech markers', () => {
    expect(() => parseTimedTranscript('[00:00 - 00:06] [Music]', 'timestamped')).toThrow(
      /at least one segment/,
    );
  });
});