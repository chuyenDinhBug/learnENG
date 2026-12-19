import { describe, expect, it } from 'vitest';
import { imageSearchResults } from '../../src/features/review/imageSearch';

describe('image search results', () => {
  it('keeps Unsplash CDN links and attribution', () => {
    expect(imageSearchResults({ results: [{ urls: { regular: 'https://images.unsplash.com/snowball.jpg' }, links: { html: 'https://unsplash.com/photos/snowball' }, alt_description: 'A snowball', width: 800, height: 600 }] })).toEqual([{ url: 'https://images.unsplash.com/snowball.jpg', sourceUrl: 'https://unsplash.com/photos/snowball', title: 'A snowball', width: 800, height: 600 }]);
  });

  it('ignores results without an HTTPS image URL', () => {
    expect(imageSearchResults({ results: [{ urls: { regular: 'http://images.example.com/a.jpg' } }] })).toEqual([]);
  });
});
