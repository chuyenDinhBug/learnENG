import { Readable } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';
import { ingBases, inflectionOf, lookupCambridgeWord, pickTranslation } from '../../scripts/cambridge-lookup-service.mjs';
import { cambridgeLookupPlugin } from '../../scripts/cambridge-lookup-vite-plugin.mjs';
import { cambridgeToGloss, loadCambridgeLookups, mergeCambridgeGloss, saveCambridgeLookup } from '../../src/features/dictation/cambridgeLookup';

type Extracted = { headword: string; us: string; uk: string; senses: Array<{ pos: string; def: string; trans: string }> } | null;

function fakeBrowser(pages: Record<string, Extracted>) {
  const visited: string[] = [];
  let current: Extracted = null;
  const page = {
    goto: vi.fn(async (url: string) => { visited.push(url); current = pages[url] ?? null; }),
    locator: () => ({ count: async () => (current ? 1 : 0) }),
    evaluate: vi.fn(async (script: unknown) => (typeof script === 'string' ? current : '')),
    waitForTimeout: async () => undefined,
  };
  return { visited, usePage: async (fn: (p: typeof page, w: object) => unknown) => fn(page, { show: async () => undefined, hide: async () => undefined }) };
}

const BASE = 'https://dictionary.cambridge.org/dictionary';

describe('Cambridge lookup service', () => {
  it('detects inflections and picks the sense that fits the part of speech', () => {
    expect(inflectionOf('past participle of blow')).toEqual({ pos: 'verb', base: 'blow' });
    expect(inflectionOf('plural of child')).toEqual({ pos: 'noun', base: 'child' });
    expect(inflectionOf('a stroke or knock')).toBeNull();
    const senses = [{ pos: 'noun', def: '', trans: 'cú đánh' }, { pos: 'verb', def: '', trans: 'thổi' }, { pos: 'verb', def: '', trans: 'nổ' }];
    expect(pickTranslation(senses, 'verb')?.trans).toBe('thổi');
    expect(pickTranslation(senses, undefined)?.trans).toBe('cú đánh');
    expect(pickTranslation([{ pos: 'noun', def: 'x', trans: '' }], 'verb')).toBeUndefined();
  });

  it('looks up an inflected word through its base form and keeps the inflected pronunciation', async () => {
    const browser = fakeBrowser({
      [`${BASE}/english/blown`]: { headword: 'blown', us: 'bloʊn', uk: 'bləʊn', senses: [{ pos: 'verb', def: 'past participle of blow', trans: '' }] },
      [`${BASE}/english-vietnamese/blow`]: { headword: 'blow', us: 'bləu', uk: 'bləu', senses: [{ pos: 'noun', def: 'a stroke', trans: 'cú đánh' }, { pos: 'verb', def: 'to move', trans: 'thổi' }] },
    });
    const result = await lookupCambridgeWord(browser, 'Blown', { missingAfterMs: 30 });
    expect(result).toEqual({ word: 'blown', found: true, lemma: 'blow', pos: 'verb', ipa: 'bloʊn', vi: 'thổi', en: 'past participle of blow' });
    expect(browser.visited).toEqual([`${BASE}/english/blown`, `${BASE}/english-vietnamese/blow`]);
  });

  it('finds the inflection note on a later sense (V-ing forms) and drops the pronunciation of a redirected headword', async () => {
    const browser = fakeBrowser({
      [`${BASE}/english/running`]: { headword: 'running', us: 'ˈrʌn.ɪŋ', uk: '', senses: [{ pos: 'noun', def: 'the activity of moving fast', trans: '' }, { pos: 'verb', def: 'present participle of run', trans: '' }] },
      [`${BASE}/english-vietnamese/run`]: { headword: 'run', us: 'rʌn', uk: '', senses: [{ pos: 'noun', def: 'a jog', trans: 'cuộc chạy' }, { pos: 'verb', def: 'to move', trans: 'chạy' }] },
      [`${BASE}/english/danced`]: { headword: 'dance', us: 'dæns', uk: '', senses: [{ pos: 'verb', def: 'past simple and past participle of dance', trans: '' }] },
      [`${BASE}/english-vietnamese/dance`]: { headword: 'dance', us: 'dæns', uk: '', senses: [{ pos: 'verb', def: 'to move', trans: 'nhảy múa' }] },
    });
    expect(await lookupCambridgeWord(browser, 'running', { missingAfterMs: 30 })).toMatchObject({ lemma: 'run', pos: 'verb', vi: 'chạy', ipa: 'ˈrʌn.ɪŋ' });
    expect(await lookupCambridgeWord(browser, 'danced', { missingAfterMs: 30 })).toMatchObject({ lemma: 'dance', vi: 'nhảy múa', ipa: '' });
  });

  it('reads an -ing word as the verb form of its base when Cambridge has no inflection note', async () => {
    expect(ingBases('running')).toEqual(['run', 'runne', 'runn']);
    expect(ingBases('smiling')).toEqual(['smile', 'smil']);
    expect(ingBases('thing')).toEqual([]);
    const browser = fakeBrowser({
      [`${BASE}/english/smiling`]: { headword: 'smiling', us: 'ˈsmaɪ.lɪŋ', uk: '', senses: [{ pos: 'adjective', def: 'having a smile', trans: '' }] },
      [`${BASE}/english-vietnamese/smile`]: { headword: 'smile', us: 'smaɪl', uk: '', senses: [{ pos: 'noun', def: 'a smile', trans: 'nụ cười' }, { pos: 'verb', def: 'to smile', trans: 'mỉm cười' }] },
    });
    expect(await lookupCambridgeWord(browser, 'smiling', { missingAfterMs: 30 })).toMatchObject({ lemma: 'smile', pos: 'verb', vi: 'mỉm cười', ipa: 'ˈsmaɪ.lɪŋ' });
  });

  it('reports not found for unknown words and skips anything that is not a plain word', async () => {
    const browser = fakeBrowser({});
    expect(await lookupCambridgeWord(browser, 'qwzx', { missingAfterMs: 30 })).toEqual({ word: 'qwzx', found: false });
    expect(await lookupCambridgeWord(browser, "it's")).toEqual({ word: "it's", found: false });
    expect(await lookupCambridgeWord(browser, '../x')).toMatchObject({ found: false });
    expect(browser.visited).toHaveLength(1);
  });
});

describe('Cambridge lookup plugin', () => {
  type Middleware = (request: Readable & { method?: string }, response: { statusCode: number; body: string; setHeader: () => void; end: (b?: string) => void }) => Promise<void>;
  function handler(lookup: (browser: unknown, word: string) => Promise<unknown>) {
    let h: Middleware | undefined;
    cambridgeLookupPlugin({ browser: {}, lookup }).configureServer!({ middlewares: { use: (_p: string, fn: Middleware) => { h = fn; } } } as never);
    return async (method: string, body: string) => {
      const response = { statusCode: 200, body: '', setHeader() {}, end(value = '') { this.body = value; } };
      await h!(Object.assign(Readable.from(body), { method }), response);
      return { status: response.statusCode, body: JSON.parse(response.body) };
    };
  }

  it('answers lookups one at a time and validates the request', async () => {
    const order: string[] = [];
    const call = handler(async (_b, word) => { order.push(`start ${word}`); await new Promise((r) => setTimeout(r, 15)); order.push(`end ${word}`); return { word, found: true }; });
    const [a, b] = await Promise.all([call('POST', JSON.stringify({ word: 'one' })), call('POST', JSON.stringify({ word: 'two' }))]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(order).toEqual(['start one', 'end one', 'start two', 'end two']);
    expect((await call('GET', '')).status).toBe(405);
    expect((await call('POST', 'nope')).status).toBe(400);
    expect((await call('POST', JSON.stringify({ word: ' ' }))).status).toBe(400);
  });
});

describe('Cambridge lookup cache and chip', () => {
  it('stores lookups, ignores corrupt data and builds a chip only for found words', () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
    saveCambridgeLookup({ word: 'blown', found: true, lemma: 'blow', pos: 'verb', ipa: 'bloʊn', vi: 'thổi' }, storage);
    saveCambridgeLookup({ word: 'qwzx', found: false }, storage);
    const store = loadCambridgeLookups(storage);
    expect(Object.keys(store)).toEqual(['blown', 'qwzx']);
    expect(cambridgeToGloss(store.blown)).toEqual({ pos: ['động từ'], posKey: 'verb', ipa: '/bloʊn/', vi: 'thổi', lemma: 'blow' });
    expect(cambridgeToGloss(store.qwzx)).toBeUndefined();
    expect(loadCambridgeLookups({ getItem: () => '{bad' })).toEqual({});
  });

  it('merges a Cambridge entry into a library chip without losing a meaning the library has', () => {
    const entry = { word: 'smiling', found: true, lemma: 'smile', pos: 'verb', ipa: 'ˈsmaɪ.lɪŋ', vi: 'mỉm cười' };
    const library = { pos: ['động từ', 'danh từ'], posKey: 'verb', ipa: '', vi: '', lemma: 'smile' };
    expect(mergeCambridgeGloss(library, entry)).toEqual({ pos: ['động từ'], posKey: 'verb', ipa: '/ˈsmaɪ.lɪŋ/', vi: 'mỉm cười', lemma: 'smile' });
    expect(mergeCambridgeGloss({ ...library, vi: 'cười' }, entry)?.vi).toBe('cười');
    expect(mergeCambridgeGloss(library, { word: 'x', found: false })).toBe(library);
    expect(mergeCambridgeGloss(undefined, undefined)).toBeUndefined();
  });
});
