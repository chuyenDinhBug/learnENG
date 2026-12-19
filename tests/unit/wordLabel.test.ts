import { describe, expect, it } from 'vitest';
import { wordLabel } from '../../src/domain/wordLabel';

describe('wordLabel', () => {
  it('renders the part of speech in parentheses beside a headword', () => {
    expect(wordLabel('absolute', 'adj.')).toBe('absolute (adj.)');
  });
});
