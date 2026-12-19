export type DictationWordDiffPart = {
  kind: 'correct' | 'missing' | 'unexpected' | 'correction';
  value: string;
};

const words = (value: string) => value.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) ?? [];
const normalized = (value: string) => value.toLocaleLowerCase();

export function dictationWordDiff(
  actualText: string,
  expectedText: string,
): DictationWordDiffPart[] {
  const actual = words(actualText);
  const expected = words(expectedText);
  const costs = Array.from({ length: actual.length + 1 }, () =>
    Array<number>(expected.length + 1).fill(0),
  );

  for (let actualIndex = actual.length; actualIndex >= 0; actualIndex -= 1) {
    for (let expectedIndex = expected.length; expectedIndex >= 0; expectedIndex -= 1) {
      if (actualIndex === actual.length) {
        costs[actualIndex][expectedIndex] = expected.length - expectedIndex;
      } else if (expectedIndex === expected.length) {
        costs[actualIndex][expectedIndex] = actual.length - actualIndex;
      } else if (normalized(actual[actualIndex]) === normalized(expected[expectedIndex])) {
        costs[actualIndex][expectedIndex] = costs[actualIndex + 1][expectedIndex + 1];
      } else {
        costs[actualIndex][expectedIndex] = Math.min(
          1 + costs[actualIndex + 1][expectedIndex + 1],
          1 + costs[actualIndex + 1][expectedIndex],
          1 + costs[actualIndex][expectedIndex + 1],
        );
      }
    }
  }

  const result: DictationWordDiffPart[] = [];
  let actualIndex = 0;
  let expectedIndex = 0;
  while (actualIndex < actual.length || expectedIndex < expected.length) {
    if (actualIndex >= actual.length) {
      result.push({ kind: 'missing', value: expected[expectedIndex++] });
      continue;
    }
    if (expectedIndex >= expected.length) {
      result.push({ kind: 'unexpected', value: actual[actualIndex++] });
      continue;
    }
    if (normalized(actual[actualIndex]) === normalized(expected[expectedIndex])) {
      result.push({ kind: 'correct', value: expected[expectedIndex] });
      actualIndex += 1;
      expectedIndex += 1;
      continue;
    }

    if (costs[actualIndex][expectedIndex] === 1 + costs[actualIndex + 1][expectedIndex + 1]) {
      result.push({ kind: 'unexpected', value: actual[actualIndex] });
      result.push({ kind: 'correction', value: expected[expectedIndex] });
      actualIndex += 1;
      expectedIndex += 1;
      continue;
    }

    const deleteCost = 1 + costs[actualIndex + 1][expectedIndex];
    const insertCost = 1 + costs[actualIndex][expectedIndex + 1];
    if (deleteCost <= insertCost) {
      result.push({ kind: 'unexpected', value: actual[actualIndex++] });
    } else {
      result.push({ kind: 'missing', value: expected[expectedIndex++] });
    }
  }
  return result;
}

/**
 * Compares answers from structured inputs where every value belongs to a
 * specific word slot. Empty slots must stay meaningful; converting them to a
 * plain sentence would let a repeated word align with the wrong later slot.
 */
export function dictationPositionalWordDiff(
  actualSlots: readonly (string | undefined)[],
  expectedText: string,
): DictationWordDiffPart[] {
  const expected = words(expectedText);
  const result: DictationWordDiffPart[] = [];
  const slotCount = Math.max(actualSlots.length, expected.length);

  for (let index = 0; index < slotCount; index += 1) {
    const actual = actualSlots[index]?.trim() ?? '';
    const target = expected[index];

    if (!target) {
      if (actual) result.push({ kind: 'unexpected', value: actual });
    } else if (!actual) {
      result.push({ kind: 'missing', value: target });
    } else if (normalized(actual) === normalized(target)) {
      result.push({ kind: 'correct', value: target });
    } else {
      result.push({ kind: 'unexpected', value: actual });
      result.push({ kind: 'correction', value: target });
    }
  }

  return result;
}

export type DictationComparisonCell = {
  kind: DictationWordDiffPart['kind'];
  /** The expected word for correct, missing and correction cells; the typed word for an extra (unexpected) cell. */
  value: string;
  /** For a correction, what the learner typed in place of `value`. */
  typed?: string;
};

/**
 * Turns the flat diff into one cell per expected word for display: a wrong word the learner typed is attached to the
 * word it should have been, so it can be shown beside that word instead of as a separate stray chip.
 */
export function groupComparisonCells(parts: DictationWordDiffPart[]): DictationComparisonCell[] {
  const cells: DictationComparisonCell[] = [];
  for (let index = 0; index < parts.length; index += 1) {
    const part = parts[index];
    const following = parts[index + 1];
    if (part.kind === 'unexpected' && following?.kind === 'correction') {
      cells.push({ kind: 'correction', value: following.value, typed: part.value });
      index += 1;
    } else {
      cells.push({ kind: part.kind, value: part.value });
    }
  }
  return cells;
}
