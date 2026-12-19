export type DictationSession = { segmentIndex: number; totalSegments: number; completed: number };

export function createDictationSession(totalSegments: number): DictationSession {
  return { segmentIndex: 0, totalSegments, completed: 0 };
}

export function defaultOrder(totalSegments: number): number[] {
  return Array.from({ length: totalSegments }, (_, index) => index);
}

export function shuffleOrder(
  order: number[],
  pivot: number,
  rng: () => number = Math.random,
): number[] {
  const result = order.slice();
  for (let index = pivot + 1; index < result.length; index += 1) {
    const swapWith = Math.floor(rng() * (result.length - index)) + index;
    if (swapWith !== index) {
      const value = result[index];
      result[index] = result[swapWith];
      result[swapWith] = value;
    }
  }
  return result;
}

export function advanceDictationSegment(session: DictationSession, correct: boolean, revealed: boolean): DictationSession {
  if (!correct && !revealed) return session;
  return {
    ...session,
    segmentIndex: Math.min(session.totalSegments - 1, session.segmentIndex + 1),
    completed: Math.min(session.totalSegments, session.completed + 1),
  };
}
