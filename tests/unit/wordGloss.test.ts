import { describe, expect, it } from 'vitest';
import type { Word } from '../../src/repositories/db';
import { firstSense, functionWordGloss, posDisplay, posLabels, toGloss } from '../../src/features/dictation/wordGloss';

const word = (patch: Partial<Word>): Word => ({ id: 'w', lemma: 'main', cefr: 'A1', pos: 'adj.', vi: 'chính', uk: '/meɪn/', us: '/meɪn/', example: '', exampleVi: '', ...patch });

describe('wordGloss', () => {
  it('maps abbreviated, multi-valued tags to Vietnamese labels', () => {
    expect(posLabels('n., v.')).toEqual(['danh từ', 'động từ']);
    expect(posLabels('adj./adv.')).toEqual(['tính từ', 'trạng từ']);
    expect(posLabels('modal v.')).toEqual(['động từ khuyết thiếu']);
    expect(posLabels('definite article')).toEqual(['mạo từ']);
    expect(posLabels('')).toEqual([]);
    expect(posLabels(undefined)).toEqual([]);
  });

  it('keeps only the first sense of a multi-sense meaning', () => {
    expect(firstSense('phương tiện; cách thức; khả năng tài chính')).toBe('phương tiện');
    expect(toGloss(word({ vi: 'a; b' }), 'main')?.vi).toBe('a');
  });

  it('shows the Vietnamese label with the English abbreviation', () => {
    expect(posDisplay('tính từ')).toBe('tính từ (adj.)');
    expect(posDisplay('động từ khuyết thiếu')).toBe('động từ khuyết thiếu (modal v.)');
    expect(posDisplay('lạ')).toBe('lạ');
  });

  it('builds a gloss with IPA only when the sentence word is the stored lemma', () => {
    expect(toGloss(word({}), 'Main')).toEqual({ pos: ['tính từ'], posKey: 'adj', ipa: '/meɪn/', vi: 'chính', lemma: '' });
    expect(toGloss(word({ lemma: 'go', pos: 'v.', vi: 'đi', us: '/goʊ/' }), 'went')).toEqual({ pos: ['động từ'], posKey: 'verb', ipa: '', vi: 'đi', lemma: 'go' });
  });

  it('ignores placeholder data and returns nothing when empty', () => {
    expect(toGloss(word({ vi: 'Chưa có nghĩa tiếng Việt', uk: '—', us: '—', pos: 'chưa xác định' }), 'main')).toBeUndefined();
    expect(toGloss(undefined, 'x')).toBeUndefined();
    expect(toGloss(word({ vi: 'Chưa có nghĩa tiếng Việt' }), 'main')?.vi).toBe('');
  });

  it('prefers the contextual AI annotation over the generic library entry', () => {
    const means = word({ lemma: 'means', pos: 'v.', vi: 'có nghĩa là', us: '/miːnz/' });
    expect(toGloss(means, 'means', 'us', { pos: 'danh từ', vi: 'phương tiện' })).toEqual({ pos: ['danh từ'], posKey: 'noun', ipa: '/miːnz/', vi: 'phương tiện', lemma: '' });
    expect(toGloss(undefined, 'vietnam', 'us', { pos: '', vi: 'Việt Nam' })).toEqual({ pos: [], posKey: '', ipa: '', vi: 'Việt Nam', lemma: '' });
  });

  it('falls back to the other accent', () => {
    expect(toGloss(word({ us: '', uk: '/ˈeə/' }), 'main')?.ipa).toBe('/ˈeə/');
    expect(toGloss(word({ us: '/a/', uk: '/b/' }), 'main', 'uk')?.ipa).toBe('/b/');
  });

  it('glosses pronouns and contractions from a built-in table instead of the library', () => {
    expect(functionWordGloss('It')).toMatchObject({ pos: ['đại từ'], posKey: 'pron', vi: 'nó' });
    expect(functionWordGloss("It's")).toMatchObject({ posKey: 'pron', lemma: 'it is / has' });
    expect(functionWordGloss('hasn\u2019t')).toMatchObject({ pos: ['trợ động từ'], vi: 'chưa / không có', lemma: 'has not' });
    expect(functionWordGloss('table')).toBeUndefined();
    // Even when the library has a (wrong) entry for the same spelling, the table wins.
    expect(toGloss(word({ lemma: 'IT', pos: 'n.' }), 'it')?.posKey).toBe('pron');
  });

  it('splits contractions that are not in the table into a base word and an ending', () => {
    expect(functionWordGloss("mustn't")).toMatchObject({ pos: ['trợ động từ'], lemma: 'must not', vi: '' });
    expect(functionWordGloss("who'll")).toMatchObject({ lemma: 'who will' });
    expect(functionWordGloss("what\u2019s")).toMatchObject({ lemma: 'what is / has' });
    // "'s" after an ordinary word is a possessive, not a contraction.
    expect(functionWordGloss("John's")).toBeUndefined();
    expect(functionWordGloss("o'clock")).toBeUndefined();
  });

  it('glosses forms of be, have, do and the modal verbs', () => {
    expect(functionWordGloss('been')).toMatchObject({ pos: ['động từ', 'trợ động từ'], posKey: 'verb', vi: 'đã là / ở', lemma: 'be' });
    expect(functionWordGloss('Has')).toMatchObject({ vi: 'có / đã', lemma: 'have' });
    // The library's IPA is kept when the sentence word is the stored lemma itself.
    expect(toGloss(word({ lemma: 'be', pos: 'v.', vi: 'là', us: '/bi/' }), 'be')).toMatchObject({ ipa: '/bi/', vi: 'là / ở' });
    expect(toGloss(word({ lemma: 'be', pos: 'v.', vi: 'là', us: '/bi/' }), 'are')?.ipa).toBe('');
    expect(functionWordGloss('could')).toMatchObject({ pos: ['động từ khuyết thiếu'], posKey: 'verb' });
  });

  it('does not match an all-caps abbreviation entry with a lower-case word', () => {
    const it = word({ lemma: 'TV', pos: 'n.', vi: 'ti vi' });
    expect(toGloss(it, 'tv')).toBeUndefined();
    expect(toGloss(it, 'TV')?.vi).toBe('ti vi');
  });
});
