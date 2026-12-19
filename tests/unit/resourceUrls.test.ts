import { describe, expect, it } from 'vitest';
import { isSafeMediaUrl } from '../../src/features/review/resourceUrls';

describe('review resource URLs', () => {
  it('only permits direct HTTPS image or GIF URLs', () => {
    expect(isSafeMediaUrl('https://cdn.example.com/card.gif')).toBe(true);
    expect(isSafeMediaUrl('http://cdn.example.com/card.gif')).toBe(false);
    expect(isSafeMediaUrl('https://example.com/page')).toBe(false);
  });
});
