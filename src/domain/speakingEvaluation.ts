import {
  dictationWordDiff,
  groupComparisonCells,
  type DictationComparisonCell,
} from './dictationWordDiff';

export type SpeakingEvaluation = {
  cells: DictationComparisonCell[];
  correctCount: number;
  expectedCount: number;
  accuracy: number;
};

export function evaluateSpeakingAttempt(spokenText: string, expectedText: string): SpeakingEvaluation {
  const cells = groupComparisonCells(dictationWordDiff(spokenText, expectedText));
  const expectedCells = cells.filter((cell) => cell.kind !== 'unexpected');
  const correctCount = expectedCells.filter((cell) => cell.kind === 'correct').length;
  const expectedCount = expectedCells.length;
  const accuracy = expectedCount ? Math.round((correctCount / expectedCount) * 100) : 0;
  return { cells, correctCount, expectedCount, accuracy };
}

export type SpeechRecognitionAlternativeLike = {
  transcript: string;
};

export type SpeechRecognitionResultLike = {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
};

export type SpeechRecognitionResultEventLike = {
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
};

export type SpeechRecognitionErrorEventLike = {
  error: string;
};

export type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionResultEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

type WindowWithSpeech = Window & {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
};

export function getSpeechRecognitionConstructor(
  target: Window | undefined = typeof window === 'undefined' ? undefined : window,
): SpeechRecognitionConstructor | null {
  if (!target) return null;
  const candidate = target as WindowWithSpeech;
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null;
}

export function extractRecognitionTranscript(event: SpeechRecognitionResultEventLike): string {
  const parts: string[] = [];
  for (let index = 0; index < event.results.length; index += 1) {
    const result = event.results[index];
    const first = result?.[0]?.transcript?.trim();
    if (first) parts.push(first);
  }
  return parts.join(' ').trim();
}
