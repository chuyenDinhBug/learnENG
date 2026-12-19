import { describe, expect, it } from 'vitest';
import { runConcurrent } from '../../scripts/crawl-runner.mjs';

describe('runConcurrent', () => {
  it('limits active work to the configured concurrency', async () => {
    let active = 0;
    let peak = 0;

    await runConcurrent([1, 2, 3, 4, 5], 2, async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 5));
      active -= 1;
    });

    expect(peak).toBe(2);
  });
});
