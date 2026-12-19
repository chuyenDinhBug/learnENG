import { describe, expect, it } from 'vitest';
import { exampleHeading, meaningDescription } from '../../src/domain/wordPresentation';

describe('word presentation', () => {
  it('puts usage beneath meaning and keeps context out of each example heading', () => {
    const word = { pos: 'adjective', definition: undefined, usage: 'Dùng để nhấn mạnh mức độ hoàn toàn.', context: 'Nhận xét mạnh và quy tắc.' };

    expect(meaningDescription(word)).toBe('Dùng để nhấn mạnh mức độ hoàn toàn.');
    expect(exampleHeading(word)).toBe('Ví dụ thực tế');
  });
});
