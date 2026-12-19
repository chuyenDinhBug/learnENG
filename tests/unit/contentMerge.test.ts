import { describe, expect, it } from 'vitest';
import { mergeLearningContent } from '../../src/domain/contentMerge';

describe('mergeLearningContent', () => {
  it('uses generated Vietnamese meaning and first bilingual example without replacing IPA', () => {
    const merged = mergeLearningContent(
      { vi: 'Chưa có nghĩa tiếng Việt', example: 'Nội dung học đang được bổ sung.', exampleVi: '', uk: '/əˈprəʊtʃ/', us: '/əˈproʊtʃ/' },
      { vi: 'cách tiếp cận', usage: 'Dùng cho phương pháp giải quyết vấn đề.', context: 'công việc', examples: [{ en: 'We need a new approach.', vi: 'Chúng ta cần một cách tiếp cận mới.' }] },
    );

    expect(merged.vi).toBe('cách tiếp cận');
    expect(merged.example).toBe('We need a new approach.');
    expect(merged.exampleVi).toBe('Chúng ta cần một cách tiếp cận mới.');
    expect(merged.uk).toBe('/əˈprəʊtʃ/');
  });
});
