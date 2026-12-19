import { describe, expect, it } from 'vitest';
import { youtubeSegmentUrl } from '../../src/features/dictation/youtubeSegment';

describe('youtubeSegmentUrl', () => {
  it('enables player control without making the full video end at a URL boundary', () => {
    const url = youtubeSegmentUrl('iG9CE55wbtY', 67.843, 76, 2);
    expect(url).toContain('autoplay=0');
    expect(url).toContain('start=67');
    expect(url).not.toContain('start=67.843');
    expect(url).toContain('enablejsapi=1');
    expect(url).toContain('cc_load_policy=0');
    expect(url).not.toContain('end=');
    expect(url).not.toContain('loop=');
  });
});
