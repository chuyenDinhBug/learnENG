import { cleanDictationText, type DictationSegment, validateLesson } from '../../domain/dictation';

export type TranscriptFormat = 'srt' | 'vtt' | 'timestamped';

const toSeconds = (value: string) => {
  const parts = value.trim().replace(',', '.').split(':').map(Number);
  if (parts.some(Number.isNaN) || parts.length < 2 || parts.length > 3) throw new Error('Invalid timestamp.');
  const [hours, minutes, seconds] = parts.length === 3 ? parts : [0, parts[0], parts[1]];
  return hours * 3600 + minutes * 60 + seconds;
};

function parsedSegment(id: string, start: string, end: string, text: string): DictationSegment {
  return { id, startSeconds: toSeconds(start), endSeconds: toSeconds(end), text: cleanDictationText(text) };
}

export function parseTimedTranscript(input: string, format: TranscriptFormat): DictationSegment[] {
  const body = format === 'vtt' ? input.replace(/^WEBVTT[^\n]*\n/i, '') : input;
  const blocks = body.trim().split(/\n\s*\n/).filter(Boolean);
  const segments = format === 'timestamped'
    ? body.split('\n').filter(Boolean).map((line, index) => {
      const match = line.match(/^\s*\[(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?)\s*(?:-|–|—)\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?)\]\s*(.+)$/);
      if (!match) throw new Error('Each line needs a [start - end] timestamp.');
      return parsedSegment(`segment-${index + 1}`, match[1], match[2], match[3]);
    })
    : blocks.map((block, index) => {
      const lines = block.split('\n').map(line => line.trim()).filter(Boolean);
      const timingIndex = lines.findIndex(line => line.includes('-->'));
      if (timingIndex < 0) throw new Error('Each caption needs a timestamp.');
      const [start, end] = lines[timingIndex].split('-->').map(item => item.trim().split(/\s+/)[0]);
      return parsedSegment(`segment-${index + 1}`, start, end, lines.slice(timingIndex + 1).join(' '));
    });
  const usable = segments.filter(segment => /[\p{L}\p{N}]/u.test(segment.text));
  validateLesson({ segments: usable });
  return usable;
}
