// Looks up one English word on Cambridge Dictionary in a tab of the shared browser window, the same way a person would:
// open the English page, then the English-Vietnamese page. Results are small and meant to be cached by the caller.

export class CambridgeLookupError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const BASE = 'https://dictionary.cambridge.org/dictionary';
const WORD = /^[a-z]+$/;
const ENTRY = '.entry-body';

const EXTRACT = `() => {
  const text = (el) => (el?.innerText ?? '').replace(/\\s+/g, ' ').trim();
  if (!document.querySelector('.entry-body')) return null;
  const ipaOf = (accent) => text(document.querySelector('.dpron-i.' + accent + ' .ipa'));
  // The part of speech sits in a header that precedes its senses, so walk headers and senses in document order.
  const senses = [];
  let pos = '';
  for (const node of document.querySelectorAll('.entry-body .dpos-g .pos, .entry-body .pos-header .pos, .entry-body .def-block, .entry-body .ddef_block')) {
    if (node.classList.contains('pos')) { pos = text(node).toLowerCase() || pos; continue; }
    senses.push({ pos, def: text(node.querySelector('.def')), trans: text(node.querySelector('.trans')) });
  }
  return {
    headword: text(document.querySelector('.headword')).toLowerCase(),
    us: ipaOf('us') || text(document.querySelector('.ipa')),
    uk: ipaOf('uk'),
    senses: senses.filter((sense) => sense.def || sense.trans),
  };
}`;

const INFLECTIONS = [
  [/^(?:past (?:simple|tense|participle)|present participle|third[- ]person|-?ing form)/i, 'verb'],
  [/^plural/i, 'noun'],
  [/^(?:comparative|superlative)/i, 'adjective'],
];

/** "past participle of blow" -> { pos: "verb", base: "blow" }. */
export function inflectionOf(definition) {
  const text = definition ?? '';
  for (const [pattern, pos] of INFLECTIONS) {
    if (pattern.test(text)) {
      const base = text.match(/\bof (?:the )?([a-z]+)/i)?.[1]?.toLowerCase();
      return { pos, base };
    }
  }
  return null;
}

/** Picks the Vietnamese sense that fits the wanted part of speech, else the first one that has a translation. */
export function pickTranslation(senses, wantedPos) {
  const withTrans = (senses ?? []).filter((sense) => sense.trans);
  return withTrans.find((sense) => wantedPos && sense.pos.startsWith(wantedPos)) ?? withTrans[0];
}

/** Possible base verbs of an -ing word: "running" -> run, "smiling" -> smile, "playing" -> play. */
export function ingBases(word) {
  if (!/^[a-z]{3,}ing$/.test(word)) return [];
  const stem = word.slice(0, -3);
  const bases = [];
  if (/([b-df-hj-np-tv-z])\1$/.test(stem)) bases.push(stem.slice(0, -1));
  bases.push(`${stem}e`, stem);
  return [...new Set(bases)].filter((base) => base.length >= 2);
}

async function loadEntry(page, url, { show, hide }, missingAfterMs = 15_000) {
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const start = Date.now();
  let shown = false;
  for (;;) {
    if (await page.locator(ENTRY).count()) {
      if (shown) await hide?.();
      return page.evaluate(`(${EXTRACT})()`);
    }
    const body = await page.evaluate(() => (document.body?.innerText ?? '').slice(0, 400)).catch(() => '');
    const challenge = /security verification|Just a moment|Verify you are human/i.test(body);
    // Cambridge's own "no definition" page, or a page that never produces an entry, means the word is unknown.
    if (!challenge && (/we have no definition|no results|did you spell/i.test(body) || Date.now() - start > missingAfterMs)) return null;
    // A verification page normally clears by itself. If it does not, bring the window forward so the person can finish it.
    if (challenge && !shown && Date.now() - start > 8_000) {
      shown = true;
      await show?.();
    }
    if (Date.now() - start > 120_000) throw new CambridgeLookupError('VERIFICATION_TIMEOUT', 'Cambridge đang yêu cầu xác minh. Hoàn tất xác minh trong cửa sổ trình duyệt rồi thử lại.');
    await page.waitForTimeout(700);
  }
}

export async function lookupCambridgeWord(browser, rawWord, { missingAfterMs } = {}) {
  const word = String(rawWord ?? '').trim().toLowerCase();
  if (!WORD.test(word)) return { word, found: false };
  return browser.usePage(async (page, windowControls) => {
    const english = await loadEntry(page, `${BASE}/english/${word}`, windowControls, missingAfterMs);
    if (!english?.senses.length) return { word, found: false };
    // "running" is its own noun entry first and only later "present participle of run", so check every sense.
    let inflection = english.senses.map((sense) => inflectionOf(sense.def)).find(Boolean) ?? null;
    let lemma = inflection?.base ?? (english.headword || word);
    let vietnamese = await loadEntry(page, `${BASE}/english-vietnamese/${lemma}`, windowControls, missingAfterMs).catch(() => null);
    // Cambridge gives "running" and "smiling" their own adjective entries, but in a sentence they are usually the
    // -ing form of a verb, so prefer the base verb when there is one.
    if (!inflection) {
      for (const base of ingBases(word)) {
        const candidate = await loadEntry(page, `${BASE}/english-vietnamese/${base}`, windowControls, missingAfterMs).catch(() => null);
        if (candidate?.senses.some((sense) => sense.pos.startsWith('verb') && sense.trans)) {
          inflection = { pos: 'verb', base };
          lemma = base;
          vietnamese = candidate;
          break;
        }
      }
    }
    const sense = pickTranslation(vietnamese?.senses, inflection?.pos);
    return {
      word,
      found: true,
      lemma: lemma === word ? '' : lemma,
      pos: sense?.pos || english.senses[0].pos || '',
      // The pronunciation belongs to the page's headword; it is wrong for the word asked about when Cambridge redirected.
      ipa: !english.headword || english.headword === word ? english.us || english.uk || '' : '',
      vi: sense?.trans ?? '',
      en: english.senses[0].def,
    };
  });
}
