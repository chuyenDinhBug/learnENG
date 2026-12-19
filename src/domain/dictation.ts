export type DictationMode = 'free' | 'word-frame' | 'first-letter';
export type DictationSettings = { mode: DictationMode; ignoreCase: boolean; ignorePunctuation: boolean };
export type DictationSegment = { id: string; startSeconds: number; endSeconds: number; text: string };

const namedEntities: Record<string, string> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&quot;': '"',
  '&apos;': "'",
  '&#39;': "'",
  '&gt;': '>',
  '&lt;': '<',
  '&hellip;': '…',
  '&mdash;': '—',
  '&ndash;': '–',
};

// YouTube annotates captions with cues such as [Music], [Applause], [Cheers], [Foreign], [BLANK_AUDIO]. Square-bracket
// notes are never speech, so they all go. Parentheses can be real speech, so only known sound cues are removed there.
const squareBracketNote = /[[【][^\]】]*[\]】]/g;
const nonSpeechBracket =
  /[(（]\s*(?:♪\s*)?\b(?:music|applause|applauding|laughter|laughs|laughing|laugh|laugher|singing|song|sound|tone|instrumental|cheering|cheers|cheer|clapping|crowd|audience|noise|silence|inaudible|crosstalk|foreign|blank_audio|sighs|sigh|coughs|gasps|chuckles|humming|whistling|>>>?)\b[^)）]*[)）]/gi;
const musicNotes = /[♪♫]+/g;

export function cleanDictationText(text: string): string {
  let value = text
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(squareBracketNote, ' ')
    .replace(nonSpeechBracket, ' ')
    .replace(musicNotes, ' ')
    .replace(/&nbsp;/g, ' ')
    .trim();
  for (let pass = 0; pass < 2; pass += 1) {
    value = value
      .replace(/&[a-z]+;/gi, match => namedEntities[match.toLowerCase()] ?? match)
      .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_match, decimal: string) => String.fromCodePoint(Number.parseInt(decimal, 10)));
  }
  return value.replace(/[<>]/g, ' ').replace(/\s+/g, ' ').replace(/\s+([,.;?!…])/g, '$1').trim();
}

export function sanitizeLessonText(lesson: DictationLesson): DictationLesson {
  const segments = lesson.segments
    .map(segment => ({ ...segment, text: cleanDictationText(segment.text) }))
    .filter(segment => /[\p{L}\p{N}]/u.test(segment.text));
  return { ...lesson, segments: segments.length ? segments : lesson.segments };
}
export type DictationLesson = {
  id: string;
  source: 'ted' | 'bbc' | 'youtube' | 'youtube-import';
  title: string;
  speaker?: string;
  level: string;
  youtubeId: string;
  sourceUrl?: string;
  segments: DictationSegment[];
  /** AI word annotations from the import step: segment id -> lower-case word -> contextual part of speech and meaning. */
  glosses?: Record<string, Record<string, LessonGloss>>;
};
export type LessonGloss = { pos: string; vi: string };

export function validateLesson(lesson: Pick<DictationLesson, 'segments'>): void {
  if (!lesson.segments.length) throw new Error('A dictation lesson needs at least one segment.');
  let previousEnd = -1;
  for (const segment of lesson.segments) {
    if (!segment.id || !segment.text.trim()) throw new Error('Each segment needs an id and text.');
    if (!Number.isFinite(segment.startSeconds) || !Number.isFinite(segment.endSeconds) || segment.startSeconds < 0 || segment.endSeconds <= segment.startSeconds) throw new Error('Each segment needs a valid timestamp range.');
    if (segment.startSeconds < previousEnd) throw new Error('Dictation segments must not overlap.');
    previousEnd = segment.endSeconds;
  }
}
