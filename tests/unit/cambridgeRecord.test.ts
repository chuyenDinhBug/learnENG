import { describe, expect, it } from 'vitest';
import { compactCambridgeRecord } from '../../scripts/cambridge-record.mjs';

describe('compactCambridgeRecord', () => {
  it('preserves parsed Cambridge fields while discarding raw markdown', () => {
    const record = compactCambridgeRecord({
      url: 'https://dictionary.cambridge.org/dictionary/english/approach',
      markdown: '# huge raw source',
      ipa: { uk: '/əˈprəʊtʃ/', us: '/əˈproʊtʃ/' },
      examples: ['We need a new approach.'],
      fetchedAt: '2026-08-29T00:00:00.000Z',
    });

    expect(record).toEqual({
      url: 'https://dictionary.cambridge.org/dictionary/english/approach',
      ipa: { uk: '/əˈprəʊtʃ/', us: '/əˈproʊtʃ/' },
      examples: ['We need a new approach.'],
      fetchedAt: '2026-08-29T00:00:00.000Z',
    });
  });
});
