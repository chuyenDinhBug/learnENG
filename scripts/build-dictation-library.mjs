import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const lessons = [
  { id: "a2-listening-coffee", source: "youtube", title: "Coffee", speaker: "Listening Time", level: "A2", youtubeId: "Hi8Z1aQT3Lw", mode: "words" },
  { id: "a2-listening-travel", source: "youtube", title: "Travel", speaker: "Listening Time", level: "A2", youtubeId: "gOMypAhVaXE", mode: "words", wordCorrections: { 239: "and" } },
  { id: "a2-listening-learning", source: "youtube", title: "Learning English", speaker: "Listening Time", level: "A2", youtubeId: "Z-GfkjPXCwc", mode: "words" },
  { id: "a2-listening-seasons", source: "youtube", title: "Seasons", speaker: "Listening Time", level: "A2", youtubeId: "GH7x5w7mtjE", mode: "words" },
  { id: "b1-ted-schools-creativity", source: "ted", title: "Do schools kill creativity?", speaker: "Sir Ken Robinson", level: "B1", youtubeId: "iG9CE55wbtY", mode: "sentences", sourceUrl: "https://www.ted.com/talks/ken_robinson_says_schools_kill_creativity" },
  { id: "b1-ted-procrastination", source: "ted", title: "Inside the mind of a master procrastinator", speaker: "Tim Urban", level: "B1", youtubeId: "arj7oStGLkU", mode: "sentences", sourceUrl: "https://www.ted.com/talks/tim_urban_inside_the_mind_of_a_master_procrastinator" },
  { id: "b1-ted-great-leaders", source: "ted", title: "How great leaders inspire action", speaker: "Simon Sinek", level: "B1", youtubeId: "qp0HIF3SfI4", mode: "sentences", sourceUrl: "https://www.ted.com/talks/simon_sinek_how_great_leaders_inspire_action" },
  { id: "b1-ted-powerful-speaking", source: "ted", title: "How to speak so that people want to listen", speaker: "Julian Treasure", level: "B1", youtubeId: "eIho2S0ZahI", mode: "sentences", sourceUrl: "https://www.ted.com/talks/julian_treasure_how_to_speak_so_that_people_want_to_listen" },
];

const timeToSeconds = (value) => {
  const parts = value.split(":").map(Number);
  return parts.length === 3
    ? parts[0] * 3600 + parts[1] * 60 + parts[2]
    : parts[0] * 60 + parts[1];
};

const namedEntities = {
  "&amp;": "&",
  "&quot;": '"',
  "&apos;": "'",
  "&#39;": "'",
  "&gt;": ">",
  "&lt;": "<",
  "&hellip;": "…",
  "&mdash;": "—",
  "&ndash;": "–",
};

const decodeEntities = (value) =>
  value
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_match, decimal) => String.fromCodePoint(Number.parseInt(decimal, 10)))
    .replace(/&[a-z]+;/gi, (match) => namedEntities[match.toLowerCase()] ?? match)
    .replace(/&[a-z]+;/gi, (match) => namedEntities[match.toLowerCase()] ?? match);

const nonSpeechBracket =
  /[\[(（]\s*(?:♪\s*)?\b(?:music|applause|laughter|laugh|laugher|singing|song|sound|tone|instrumental|cheering|crowd|audience|noise|silence|inaudible|>>>?)\b[^)\]）]*[)\]）]/gi;

const decodeText = (value) =>
  decodeEntities(value)
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/[<>]/g, " ")
    .replace(nonSpeechBracket, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;?!…])/g, "$1")
    .trim();

export function parseVtt(input) {
  const lines = input.replace(/\r/g, "").split("\n");
  const cues = [];
  for (let index = 0; index < lines.length; index += 1) {
    if (!lines[index].includes("-->")) continue;
    const timing = lines[index].match(/([\d:.]+)\s*-->\s*([\d:.]+)/);
    if (!timing) continue;
    const textLines = [];
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      if (lines[cursor].includes("-->")) break;
      if (lines[cursor].trim() && !/^\d+$/.test(lines[cursor].trim()))
        textLines.push(lines[cursor]);
    }
    cues.push({
      start: timeToSeconds(timing[1]),
      end: timeToSeconds(timing[2]),
      lines: textLines,
    });
  }
  return cues;
}

const capitalize = (value) =>
  value ? `${value[0].toUpperCase()}${value.slice(1)}` : value;

export function extractWordEvents(input) {
  const cues = Array.isArray(input) ? input : parseVtt(input);
  const events = [];
  for (const cue of cues) {
    const line = cue.lines.at(-1) ?? "";
    const firstTimestamp = line.search(/<\d{2}:\d{2}:\d{2}[.,]\d{3}>/);
    if (firstTimestamp < 0) {
      // YouTube occasionally exposes a newly spoken word in a stable cue
      // without an inline word timestamp. The 10ms duplicate cues are only
      // rolling-history snapshots and must be ignored.
      if (cue.end - cue.start >= 0.08) {
        const stableText = decodeText(line);
        if (stableText) {
          const stableTokens = stableText.toLowerCase().split(/\s+/);
          const spokenTokens = events
            .flatMap((event) => event.text.toLowerCase().split(/\s+/))
            .slice(-stableTokens.length);
          const repeatsHistory =
            spokenTokens.length === stableTokens.length &&
            stableTokens.every((token, index) => token === spokenTokens[index]);
          if (!repeatsHistory) events.push({ time: cue.start, text: stableText });
        }
      }
      continue;
    }
    const prefix = decodeText(line.slice(0, firstTimestamp));
    if (prefix) events.push({ time: cue.start, text: prefix });
    const matcher = /<(\d{2}:\d{2}:\d{2}[.,]\d{3})><c[^>]*>\s*([^<]+)<\/c>/g;
    for (const match of line.matchAll(matcher))
      events.push({
        time: timeToSeconds(match[1].replace(",", ".")),
        text: decodeText(match[2]),
      });
  }
  const unique = new Map();
  for (const event of events) {
    for (const token of event.text.split(/\s+/).filter(Boolean)) {
      const key = `${event.time.toFixed(3)}:${token.toLowerCase()}`;
      if (!unique.has(key)) unique.set(key, { ...event, text: token });
    }
  }
  return [...unique.values()].sort((a, b) => a.time - b.time);
}

export function segmentWordTimedVtt(input) {
  const events = extractWordEvents(input);
  const segments = [];
  let current = [];
  const flush = (nextTime) => {
    if (!current.length) return;
    const start = current[0].time;
    const last = current.at(-1).time;
    const end = Math.max(
      start + 0.35,
      Math.min(nextTime == null ? last + 0.85 : nextTime - 0.04, last + 0.9),
    );
    const sentence = capitalize(current.map((event) => event.text).join(" "));
    if (sentence.replace(/[^A-Za-z]/g, "").length >= 2)
      segments.push({ startSeconds: start, endSeconds: end, text: /[.?!]$/.test(sentence) ? sentence : `${sentence}.` });
    current = [];
  };
  events.forEach((event, index) => {
    current.push(event);
    const next = events[index + 1];
    const gap = next ? next.time - event.time : Infinity;
    const duration = event.time - current[0].time;
    if (
      !next ||
      current.length >= 16 ||
      (duration >= 7.5 && current.length >= 7) ||
      (gap >= 0.8 && current.length >= 3)
    )
      flush(next?.time);
  });
  return segments.filter(
    (segment) =>
      !/^(?:\[(?:music|applause|laughter)\]\s*)+$/i.test(segment.text),
  );
}

const normalizedWord = (value) =>
  value
    .toLowerCase()
    .replaceAll("’", "'")
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "");

export function segmentPunctuatedWordVtt(input, punctuatedText, wordCorrections = {}) {
  const events = extractWordEvents(input);
  const tokens = punctuatedText.trim().split(/\s+/).filter(Boolean);
  if (events.length !== tokens.length)
    throw new Error(
      `Punctuated transcript has ${tokens.length} words; expected ${events.length}.`,
    );
  events.forEach((event, index) => {
    const expected = wordCorrections[index + 1] ?? event.text;
    if (normalizedWord(expected) !== normalizedWord(tokens[index]))
      throw new Error(
        `Punctuated transcript changed word ${index + 1}: “${event.text}” → “${tokens[index]}”.`,
      );
  });

  const segments = [];
  let startIndex = 0;
  const flush = (endIndex, interrupted = false) => {
    const wordCount = endIndex - startIndex + 1;
    const chunkCount = wordCount > 15 ? Math.ceil(wordCount / 12) : 1;
    let chunkStart = startIndex;
    for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
      const remainingWords = endIndex - chunkStart + 1;
      const remainingChunks = chunkCount - chunkIndex;
      const chunkLength = Math.round(remainingWords / remainingChunks);
      const chunkEnd = chunkStart + chunkLength - 1;
      const first = events[chunkStart];
      const last = events[chunkEnd];
      const next = events[chunkEnd + 1];
      const end = Math.max(
        first.time + 0.15,
        Math.min(next ? next.time - 0.04 : last.time + 0.85, last.time + 0.85),
      );
      const text = tokens.slice(chunkStart, chunkEnd + 1).join(" ").replace(/\s+([,.;?!])/g, "$1");
      const isFinalChunk = chunkIndex === chunkCount - 1;
      segments.push({
        startSeconds: first.time,
        endSeconds: end,
        text: interrupted && isFinalChunk && !/[.?!]["')\]]*$/.test(text) ? `${text}…` : text,
      });
      chunkStart = chunkEnd + 1;
    }
    startIndex = endIndex + 1;
  };

  tokens.forEach((token, index) => {
    if (
      index > startIndex &&
      events[index].time - events[index - 1].time > 1.5
    )
      flush(index - 1, true);
    const duration = events[index].time - events[startIndex].time;
    const count = index - startIndex + 1;
    const sentenceEnd = /[.?!]["')\]]*$/.test(token);
    const clauseEnd = /[,;:]["')\]]*$/.test(token);
    if (
      sentenceEnd ||
      (clauseEnd && duration >= 8 && count >= 8) ||
      (duration >= 14 && count >= 20) ||
      index === tokens.length - 1
    )
      flush(index);
  });
  return segments.filter(
    (segment) =>
      !/^(?:\[(?:music|applause|laughter)\]\s*)+$/i.test(segment.text),
  );
}

const spokenCueText = (lines) => {
  const text = decodeText(lines.join(" "))
    .replace(/^\((?:Audience|Speaker)[^)]*\)\s*/i, "")
    .trim();
  return /^\s*[([][^\])]+[)\]]\s*$/.test(text) ? "" : text;
};

export function segmentManualCueVtt(input) {
  return parseVtt(input)
    .map((cue) => ({
      startSeconds: cue.start,
      endSeconds: cue.end,
      text: spokenCueText(cue.lines),
    }))
    .filter(
      (segment) =>
        segment.text && segment.text.replace(/[^A-Za-z]/g, "").length >= 2,
    );
}

export function segmentSentenceVtt(input) {
  const cues = parseVtt(input)
    .map((cue) => ({ ...cue, text: spokenCueText(cue.lines) }))
    .filter((cue) => cue.text);
  const segments = [];
  let current = [];
  const flush = () => {
    if (!current.length) return;
    const text = current.map((cue) => cue.text).join(" ").replace(/\s+([,.;?!])/g, "$1");
    if (text.replace(/[^A-Za-z]/g, "").length >= 2)
      segments.push({
        startSeconds: current[0].start,
        endSeconds: current.at(-1).end,
        text,
      });
    current = [];
  };
  cues.forEach((cue, index) => {
    if (current.length && cue.start - current.at(-1).end > 1.6) flush();
    current.push(cue);
    const text = current.map((item) => item.text).join(" ");
    const duration = cue.end - current[0].start;
    const words = text.split(/\s+/).length;
    const sentenceEnd = /[.?!]["']?$/.test(cue.text);
    const phraseEnd = /[,;:—-]["']?$/.test(cue.text);
    if (
      sentenceEnd ||
      words >= 30 ||
      duration >= 13 ||
      (phraseEnd && duration >= 7 && words >= 9) ||
      index === cues.length - 1
    )
      flush();
  });
  return segments;
}

const endsAtNaturalBoundary = (token) =>
  /(?:[,;:—-]|[.?!])["')\]]*$/.test(token);

export function normalizeDictationChunkLengths(
  segments,
  options = {},
) {
  if (!options || typeof options !== "object" || Array.isArray(options))
    throw new Error("Invalid dictation chunk length options.");
  const {
    targetWords = 10,
    preferredMinWords = 7,
    preferredMaxWords = 12,
    hardMaxWords = 15,
  } = options;
  const values = [targetWords, preferredMinWords, preferredMaxWords, hardMaxWords];
  if (
    !values.every((value) => Number.isInteger(value) && value > 0) ||
    preferredMinWords > targetWords ||
    targetWords > preferredMaxWords ||
    preferredMaxWords > hardMaxWords
  )
    throw new Error("Invalid dictation chunk length options.");

  return segments.flatMap((segment) => {
    const tokens = segment.text.split(/\s+/).filter(Boolean);
    if (tokens.length <= hardMaxWords) return segment;

    const chunkCount = Math.ceil(
      tokens.length / Math.min(preferredMaxWords, hardMaxWords),
    );
    const normalized = [];
    let offset = 0;
    const duration = segment.endSeconds - segment.startSeconds;

    for (let chunkIndex = 0; chunkIndex < chunkCount; chunkIndex += 1) {
      const remainingChunks = chunkCount - chunkIndex;
      const remainingWords = tokens.length - offset;
      const minimumLength = Math.max(
        1,
        remainingWords - hardMaxWords * (remainingChunks - 1),
      );
      const maximumLength = Math.min(
        hardMaxWords,
        remainingWords - (remainingChunks - 1),
      );
      const balancedLength = Math.max(
        minimumLength,
        Math.min(maximumLength, Math.round(remainingWords / remainingChunks)),
      );
      const punctuationLengths = [];
      const preferredStart = Math.max(minimumLength, preferredMinWords);
      const preferredEnd = Math.min(maximumLength, preferredMaxWords);

      for (let length = preferredStart; length <= preferredEnd; length += 1) {
        if (endsAtNaturalBoundary(tokens[offset + length - 1]))
          punctuationLengths.push(length);
      }

      const length = punctuationLengths.length
        ? punctuationLengths.sort(
          (left, right) =>
            Math.abs(left - balancedLength) - Math.abs(right - balancedLength) ||
            Math.abs(left - targetWords) - Math.abs(right - targetWords) ||
            left - right,
        )[0]
        : balancedLength;
      const startSeconds = segment.startSeconds + duration * (offset / tokens.length);
      offset += length;
      const endSeconds = offset === tokens.length
        ? segment.endSeconds
        : segment.startSeconds + duration * (offset / tokens.length);

      normalized.push({
        ...segment,
        startSeconds,
        endSeconds,
        text: tokens.slice(offset - length, offset).join(" "),
      });
    }
    return normalized;
  });
}

function validateSegments(segments, id) {
  if (!segments.length) throw new Error(`${id}: no usable segments`);
  let previousEnd = -1;
  segments.forEach((segment, index) => {
    if (!segment.text || segment.endSeconds <= segment.startSeconds)
      throw new Error(`${id}: invalid segment ${index + 1}`);
    if (segment.startSeconds < previousEnd)
      throw new Error(`${id}: overlapping segment ${index + 1}`);
    previousEnd = segment.endSeconds;
  });
}

export async function buildLibrary(captionsDirectory) {
  const output = [];
  for (const lesson of lessons) {
    const input = await readFile(join(captionsDirectory, `${lesson.youtubeId}.en.vtt`), "utf8");
    let rawSegments;
    if (lesson.mode === "words") {
      let punctuatedText;
      try {
        punctuatedText = await readFile(
          join(captionsDirectory, `${lesson.youtubeId}.punctuated.txt`),
          "utf8",
        );
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
      }
      rawSegments = punctuatedText
        ? segmentPunctuatedWordVtt(input, punctuatedText, lesson.wordCorrections)
        : segmentWordTimedVtt(input);
    } else rawSegments = segmentManualCueVtt(input);
    const segments = rawSegments.map((segment, index) => ({
      id: `segment-${index + 1}`,
      startSeconds: Number(segment.startSeconds.toFixed(6)),
      endSeconds: Number(segment.endSeconds.toFixed(6)),
      text: segment.text,
    }));
    validateSegments(segments, lesson.id);
    const { mode, wordCorrections, ...metadata } = lesson;
    output.push({
      ...metadata,
      sourceUrl: lesson.sourceUrl ?? `https://www.youtube.com/watch?v=${lesson.youtubeId}`,
      segments,
    });
  }
  return output;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const captionsDirectory = process.argv[2];
  const outputFile = process.argv[3];
  if (!captionsDirectory || !outputFile)
    throw new Error("Usage: node scripts/build-dictation-library.mjs <captions-dir> <output.json>");
  const library = await buildLibrary(captionsDirectory);
  await writeFile(outputFile, `${JSON.stringify(library, null, 2)}\n`);
  for (const lesson of library)
    console.log(`${lesson.level} | ${lesson.segments.length} segments | ${lesson.title}`);
}
