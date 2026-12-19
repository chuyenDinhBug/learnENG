import { describe, expect, it } from 'vitest';
import { isSupportedMediaFile } from '../../src/domain/mediaAttachment';

describe('media attachment validation', () => {
  it('accepts image and GIF files selected from the device', () => {
    expect(isSupportedMediaFile(new File(['image'], 'card.gif', { type: 'image/gif' }))).toBe(true);
  });

  it('rejects non-image files', () => {
    expect(isSupportedMediaFile(new File(['text'], 'notes.txt', { type: 'text/plain' }))).toBe(false);
  });
});
