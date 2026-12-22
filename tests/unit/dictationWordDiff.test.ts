import { describe, expect, it } from 'vitest';
import {
  dictationPositionalWordDiff,
  dictationWordDiff,
  groupComparisonCells,
  withAnchoredTokens,
} from '../../src/domain/dictationWordDiff';
import { lemmaCandidates, normalizeLookupToken } from '../../src/features/dictation/dictationVocabularyRepository';

describe('dictation word comparison', () => {
  it('keeps correct words and places a misspelling before its correction', () => {
    expect(dictationWordDiff('I am acclimated', 'I am accustomed')).toEqual([
      { kind: 'correct', value: 'I' },
      { kind: 'correct', value: 'am' },
      { kind: 'unexpected', value: 'acclimated' },
      { kind: 'correction', value: 'accustomed' },
    ]);
  });

  it('marks a missing word without shifting the remaining sentence', () => {
    expect(dictationWordDiff('we ready now', 'we are ready now')).toEqual([
      { kind: 'correct', value: 'we' },
      { kind: 'missing', value: 'are' },
      { kind: 'correct', value: 'ready' },
      { kind: 'correct', value: 'now' },
    ]);
  });

  it('aligns each entered word with its sentence position before marking the rest missing', () => {
    expect(
      dictationWordDiff(
        'Imagine a shap a',
        'Imagine a ship struggling in an endless storm',
      ),
    ).toEqual([
      { kind: 'correct', value: 'Imagine' },
      { kind: 'correct', value: 'a' },
      { kind: 'unexpected', value: 'shap' },
      { kind: 'correction', value: 'ship' },
      { kind: 'unexpected', value: 'a' },
      { kind: 'correction', value: 'struggling' },
      { kind: 'missing', value: 'in' },
      { kind: 'missing', value: 'an' },
      { kind: 'missing', value: 'endless' },
      { kind: 'missing', value: 'storm' },
    ]);
  });

  it('does not move a structured-slot answer to a repeated word later in the sentence', () => {
    expect(
      dictationPositionalWordDiff(
        ['a'],
        'Its captain though strong and commanding is a terrible navigator',
      ),
    ).toEqual([
      { kind: 'unexpected', value: 'a' },
      { kind: 'correction', value: 'Its' },
      { kind: 'missing', value: 'captain' },
      { kind: 'missing', value: 'though' },
      { kind: 'missing', value: 'strong' },
      { kind: 'missing', value: 'and' },
      { kind: 'missing', value: 'commanding' },
      { kind: 'missing', value: 'is' },
      { kind: 'missing', value: 'a' },
      { kind: 'missing', value: 'terrible' },
      { kind: 'missing', value: 'navigator' },
    ]);
  });
});

describe('dictation lemma candidates', () => {
  it('normalizes punctuation and offers inflection roots for shared word data', () => {
    expect(normalizeLookupToken('Schools,')).toBe('schools');
    expect(lemmaCandidates('studied')).toContain('study');
    expect(lemmaCandidates('running')).toContain('run');
    expect(lemmaCandidates('children')).toContain('child');
  });
});

describe('groupComparisonCells', () => {
  it('attaches a wrongly typed word to the word it should have been', () => {
    const cells = groupComparisonCells(dictationWordDiff('I have a cet', 'I have a cat'));
    expect(cells).toEqual([
      { kind: 'correct', value: 'I' },
      { kind: 'correct', value: 'have' },
      { kind: 'correct', value: 'a' },
      { kind: 'correction', value: 'cat', typed: 'cet' },
    ]);
  });

  it('keeps missing words and extra words as their own cells', () => {
    const missing = groupComparisonCells(dictationWordDiff('I have cat', 'I have a cat'));
    expect(missing.map((cell) => cell.kind)).toEqual(['correct', 'correct', 'missing', 'correct']);
    expect(missing[2].value).toBe('a');

    const extra = groupComparisonCells(dictationWordDiff('I have a big cat', 'I have a cat'));
    expect(extra.map((cell) => cell.kind)).toEqual(['correct', 'correct', 'correct', 'unexpected', 'correct']);
    expect(extra[3].value).toBe('big');
  });
});

describe('withAnchoredTokens', () => {
  it('puts a pre-filled number back at its place in the answer', () => {
    const sentence = 'We sold 3000 cats today';
    const cells = withAnchoredTokens(groupComparisonCells(dictationWordDiff('We sold cats today', sentence)), sentence);
    expect(cells.map((cell) => cell.value)).toEqual(['We', 'sold', '3000', 'cats', 'today']);
    expect(cells[2]).toMatchObject({ kind: 'correct', anchor: true });
  });

  it('keeps extra typed words where they were and leaves plain punctuation out', () => {
    const sentence = 'It cost $5, really.';
    const cells = withAnchoredTokens(groupComparisonCells(dictationWordDiff('It really cost really', sentence)), sentence);
    expect(cells.map((cell) => cell.value)).toContain('$5,');
    expect(cells.filter((cell) => cell.anchor)).toHaveLength(1);
  });
});
