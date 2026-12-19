import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildLibrary,
  lessons,
  normalizeDictationChunkLengths,
  segmentPunctuatedWordVtt,
  segmentSentenceVtt,
  segmentWordTimedVtt,
} from "../../scripts/build-dictation-library.mjs";

describe("dictation VTT segmenter", () => {
  it.each([
    [{ targetWords: 0 }],
    [{ preferredMinWords: -1 }],
    [{ targetWords: 10.5 }],
    [{ preferredMinWords: 11, targetWords: 10, preferredMaxWords: 12, hardMaxWords: 15 }],
  ])("rejects invalid chunk-length options: %o", (options) => {
    expect(() => normalizeDictationChunkLengths([{
      startSeconds: 1,
      endSeconds: 3,
      text: "One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.",
    }], options)).toThrow("Invalid dictation chunk length options.");
  });

  it("leaves a natural chunk of fifteen words or fewer unchanged", () => {
    const segment = {
      startSeconds: 10,
      endSeconds: 13,
      text: "One two three four five six.",
    };

    expect(normalizeDictationChunkLengths([segment])).toEqual([segment]);
  });

  it("splits a twenty-word chunk into balanced ordered timed chunks", () => {
    const normalized = normalizeDictationChunkLengths([{
      startSeconds: 10,
      endSeconds: 20,
      text: "One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.",
    }]);

    expect(normalized.map((item) => item.text.split(/\s+/).length)).toEqual([10, 10]);
    expect(normalized.map((item) => item.text).join(" ")).toBe(
      "One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.",
    );
    expect(normalized).toMatchObject([
      { startSeconds: 10, endSeconds: 15 },
      { startSeconds: 15, endSeconds: 20 },
    ]);
    expect(normalized.every((item) => item.endSeconds > item.startSeconds)).toBe(true);
  });

  it("prefers a nearby punctuation boundary over a blind balanced cut", () => {
    const normalized = normalizeDictationChunkLengths([{
      startSeconds: 4,
      endSeconds: 14,
      text: "One two three four five six seven eight, nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.",
    }]);

    expect(normalized.map((item) => item.text)).toEqual([
      "One two three four five six seven eight,",
      "nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.",
    ]);
    expect(normalized.map((item) => item.text.split(/\s+/).length)).toEqual([8, 12]);
    expect(normalized[0]).toMatchObject({ startSeconds: 4, endSeconds: 8 });
    expect(normalized[1]).toMatchObject({ startSeconds: 8, endSeconds: 14 });
  });

  it("keeps non-zero contiguous split timestamps for a one-millisecond source cue", () => {
    const normalized = normalizeDictationChunkLengths([{
      startSeconds: 1,
      endSeconds: 1.001,
      text: "One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.",
    }]);

    expect(normalized).toMatchObject([
      { startSeconds: 1, endSeconds: 1.0005 },
      { startSeconds: 1.0005, endSeconds: 1.001 },
    ]);
    expect(normalized.every((item) => item.endSeconds > item.startSeconds)).toBe(true);
  });

  it("does not invent sub-millisecond boundaries in the curated library", async () => {
    const captionsDirectory = await mkdtemp(join(tmpdir(), "dictation-library-test-"));
    const shortWordTimedVtt = `WEBVTT

00:00:01.000 --> 00:00:02.000
hello<00:00:01.500><c> world</c>`;
    const oneMillisecondSentenceVtt = `WEBVTT

00:00:01.000 --> 00:00:01.001
One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.`;
    try {
      await Promise.all(lessons.map((lesson) => writeFile(
        join(captionsDirectory, `${lesson.youtubeId}.en.vtt`),
        lesson.mode === "words" ? shortWordTimedVtt : oneMillisecondSentenceVtt,
        "utf8",
      )));

      const library = await buildLibrary(captionsDirectory);
      const segments = library.find((lesson) => lesson.id === "b1-ted-schools-creativity")?.segments;

      expect(segments).toMatchObject([
        {
          startSeconds: 1,
          endSeconds: 1.001,
          text: "One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.",
        },
      ]);
      expect(segments?.every((segment) => segment.endSeconds > segment.startSeconds)).toBe(true);
    } finally {
      await rm(captionsDirectory, { recursive: true, force: true });
    }
  });

  it("extracts new timed words without repeating rolling caption history", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:03.000
hello<00:00:01.500><c> there</c><00:00:02.000><c> my</c><00:00:02.400><c> friend</c>

00:00:03.000 --> 00:00:04.000
hello there my friend

00:00:04.000 --> 00:00:06.000
hello there my friend
welcome<00:00:04.500><c> home</c>`;

    expect(segmentWordTimedVtt(vtt).map((item) => item.text)).toEqual([
      "Hello there my friend.",
      "Welcome home.",
    ]);
  });

  it("keeps caption text even when VTT inserts whitespace-only lines", () => {
    const vtt = `WEBVTT

00:00:00.100 --> 00:00:02.000
 
hello<00:00:00.500><c> world</c>`;

    expect(segmentWordTimedVtt(vtt)[0].text).toBe("Hello world.");
  });

  it("keeps stable untimed words that complete an auto-caption phrase", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:02.000
traveling<00:00:01.200><c> is</c><00:00:01.400><c> fun</c>

00:00:02.000 --> 00:00:02.010
traveling is fun

00:00:02.010 --> 00:00:03.000
traveling is fun
today`;

    expect(segmentWordTimedVtt(vtt)[0].text).toBe("Traveling is fun today.");
  });

  it("maps restored punctuation back onto exact auto-caption word timings", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:05.000
good<00:00:01.500><c> morning</c><00:00:02.000><c> how</c><00:00:02.500><c> are</c><00:00:03.000><c> you</c><00:00:03.500><c> today</c>`;

    expect(
      segmentPunctuatedWordVtt(vtt, "Good morning! How are you today?"),
    ).toEqual([
      { startSeconds: 1, endSeconds: 1.96, text: "Good morning!" },
      { startSeconds: 2, endSeconds: 4.35, text: "How are you today?" },
    ]);
  });

  it("balances a long punctuated sentence using real word timestamps", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:12.000
one<00:00:01.500><c> two</c><00:00:02.000><c> three</c><00:00:02.500><c> four</c><00:00:03.000><c> five</c><00:00:03.500><c> six</c><00:00:04.000><c> seven</c><00:00:04.500><c> eight</c><00:00:05.000><c> nine</c><00:00:05.500><c> ten</c><00:00:06.000><c> eleven</c><00:00:06.500><c> twelve</c><00:00:07.000><c> thirteen</c><00:00:07.500><c> fourteen</c><00:00:08.000><c> fifteen</c><00:00:08.500><c> sixteen</c><00:00:09.000><c> seventeen</c><00:00:09.500><c> eighteen</c><00:00:10.000><c> nineteen</c><00:00:10.500><c> twenty</c>`;

    expect(segmentPunctuatedWordVtt(
      vtt,
      "One two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.",
    )).toEqual([
      {
        startSeconds: 1,
        endSeconds: 5.96,
        text: "One two three four five six seven eight nine ten",
      },
      {
        startSeconds: 6,
        endSeconds: 11.35,
        text: "eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty.",
      },
    ]);
  });

  it("rejects punctuation restoration that changes transcript words", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:03.000
hello<00:00:01.500><c> world</c>`;

    expect(() => segmentPunctuatedWordVtt(vtt, "Hello there.")).toThrow(
      /changed word 2/,
    );
  });

  it("accepts an explicitly reviewed auto-caption correction", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:03.000
portugal<00:00:01.500><c> in</c><00:00:02.000><c> spain</c>`;

    expect(
      segmentPunctuatedWordVtt(vtt, "Portugal and Spain.", { 2: "and" })[0].text,
    ).toBe("Portugal and Spain.");
  });

  it("does not include a long silent caption gap inside one practice segment", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:02.000
visit<00:00:01.500><c> us</c><00:00:01.800><c> at</c>

00:00:08.000 --> 00:00:10.000
now<00:00:08.500><c> welcome</c><00:00:09.000><c> back</c>`;

    expect(
      segmentPunctuatedWordVtt(vtt, "Visit us at now. Welcome back."),
    ).toEqual([
      { startSeconds: 1, endSeconds: 2.65, text: "Visit us at…" },
      { startSeconds: 8, endSeconds: 8.46, text: "now." },
      { startSeconds: 8.5, endSeconds: 9.85, text: "Welcome back." },
    ]);
  });

  it("joins manual subtitle cues into sentences and removes non-speech cues", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:02.000
This is the first

00:00:02.050 --> 00:00:03.000
complete sentence.

00:00:03.100 --> 00:00:04.000
(Laughter)

00:00:04.100 --> 00:00:05.000
And this is another one!`;

    expect(segmentSentenceVtt(vtt).map((item) => item.text)).toEqual([
      "This is the first complete sentence.",
      "And this is another one!",
    ]);
  });

  it("decodes HTML entities and strips non-speech markers from word-timed captions", () => {
    const vtt = `WEBVTT

00:00:01.000 --> 00:00:04.000
&gt;&gt;<00:00:01.500><c> hello</c><00:00:02.000><c> there</c><00:00:02.500><c> my</c><00:00:03.000><c> friend</c>

00:00:04.000 --> 00:00:06.000
[Music]<00:00:04.500><c> good</c><00:00:05.000><c> morning</c>`;

    expect(segmentWordTimedVtt(vtt).map((item) => item.text)).toEqual([
      "Hello there my friend.",
      "Good morning.",
    ]);
  });
});
