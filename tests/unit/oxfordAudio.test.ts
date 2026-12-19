import { describe, expect, it } from 'vitest';
import { extractOxfordAudioUrls } from '../../src/domain/oxfordAudio';

describe('Oxford Learner’s Dictionaries audio extraction', () => {
  it('extracts separate official UK and US MP3 URLs and ignores duplicates', () => {
    const html = '<div data-src-mp3="https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/a/aba/aband/abandon__gb_2.mp3"></div><div data-src-mp3="https://www.oxfordlearnersdictionaries.com/media/english/us_pron/a/aba/aband/abandon__us_2.mp3"></div><div data-src-mp3="https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/a/aba/aband/abandon__gb_2.mp3"></div>';

    expect(extractOxfordAudioUrls(html)).toEqual({
      uk: 'https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/a/aba/aband/abandon__gb_2.mp3',
      us: 'https://www.oxfordlearnersdictionaries.com/media/english/us_pron/a/aba/aband/abandon__us_2.mp3',
    });
  });
});
