import { describe, expect, it } from 'vitest';
import { dictionaryAudioUrl } from '../../src/domain/dictionaryAudio';

describe('dictionaryAudioUrl', () => {
  it('builds distinct UK and US Oxford audio URLs for a simple lemma', () => {
    expect(dictionaryAudioUrl('abandon', 'en-GB')).toBe('https://ssl.gstatic.com/dictionary/static/sounds/oxford/abandon--_gb_1.mp3');
    expect(dictionaryAudioUrl('abandon', 'en-US')).toBe('https://ssl.gstatic.com/dictionary/static/sounds/oxford/abandon--_us_1.mp3');
  });

  it('does not create a guessed URL for multiword or punctuated lemmas', () => {
    expect(dictionaryAudioUrl('bear/deal with', 'en-GB')).toBeUndefined();
  });
});
