import type { LessonGloss } from '../../domain/dictation';
import type { Word } from '../../repositories/db';

export type WordGloss = {
  /** Vietnamese part-of-speech labels, e.g. ["danh từ", "động từ"]. Empty when unknown. */
  pos: string[];
  /** Colour class key of the first part of speech: noun, verb, adj, adv, prep, pron, conj, det, exclam, number. */
  posKey: string;
  /** IPA of the surface form. Empty when the word in the sentence is an inflection of the stored lemma. */
  ipa: string;
  /** Short Vietnamese meaning, or empty when the library has none. */
  vi: string;
  /** Stored lemma when it differs from the word in the sentence (e.g. "are" -> "be"). */
  lemma: string;
};

const POS_LABELS: Array<[RegExp, string]> = [
  [/^(?:n|noun)$/, 'danh từ'],
  [/^(?:v|verb)$/, 'động từ'],
  [/^(?:adj|adjective)$/, 'tính từ'],
  [/^(?:adv|adverb)$/, 'trạng từ'],
  [/^(?:prep|preposition)$/, 'giới từ'],
  [/^(?:pron|pronoun)$/, 'đại từ'],
  [/^(?:conj|conjunction)$/, 'liên từ'],
  [/^(?:det|determiner)$/, 'hạn định từ'],
  [/^(?:exclam|exclamation)$/, 'thán từ'],
  [/^(?:number|numeral)$/, 'số từ'],
  [/^(?:modal v|modal verb)$/, 'động từ khuyết thiếu'],
  [/^auxiliary v(?:erb)?$/, 'trợ động từ'],
  [/^(?:definite|indefinite) article$/, 'mạo từ'],
  [/^infinitive marker$/, 'dấu "to"'],
];

const POS_KEYS: Record<string, string> = {
  'danh từ': 'noun', 'động từ': 'verb', 'động từ khuyết thiếu': 'verb', 'trợ động từ': 'verb',
  'tính từ': 'adj', 'trạng từ': 'adv', 'giới từ': 'prep', 'đại từ': 'pron', 'liên từ': 'conj',
  'hạn định từ': 'det', 'mạo từ': 'det', 'thán từ': 'exclam', 'số từ': 'number', 'dấu "to"': 'prep',
};
const POS_ABBR: Record<string, string> = {
  'danh từ': 'n.', 'động từ': 'v.', 'động từ khuyết thiếu': 'modal v.', 'trợ động từ': 'aux. v.',
  'tính từ': 'adj.', 'trạng từ': 'adv.', 'giới từ': 'prep.', 'đại từ': 'pron.', 'liên từ': 'conj.',
  'hạn định từ': 'det.', 'mạo từ': 'art.', 'thán từ': 'exclam.', 'số từ': 'num.',
};
/** "tính từ" -> "tính từ (adj.)": the Vietnamese name plus the abbreviation used by English dictionaries. */
export const posDisplay = (label: string): string => (POS_ABBR[label] ? `${label} (${POS_ABBR[label]})` : label);
export const posKey = (label: string | undefined): string => (label ? POS_KEYS[label] ?? '' : '');

// The library often joins several senses with ";". A narrow answer chip only has room for the first one.
export const firstSense = (value: string): string => value.split(/\s*;\s*/)[0].trim();

const PLACEHOLDER_VI = 'Chưa có nghĩa tiếng Việt';
const isPlaceholder = (value: string | undefined) => !value || value.trim() === '' || value.trim() === '—' || value === PLACEHOLDER_VI;

// The library stores one abbreviated, possibly multi-valued tag such as "n., v." or "adj./adv.": it cannot tell
// which one applies to this sentence, so every distinct label is returned.
export function posLabels(raw: string | undefined): string[] {
  const labels = (raw ?? '')
    .split(/[,/]/)
    .map((part) => part.trim().replace(/\.$/, '').toLowerCase())
    .filter(Boolean)
    .map((part) => POS_LABELS.find(([pattern]) => pattern.test(part))?.[1])
    .filter((label): label is string => Boolean(label));
  return [...new Set(labels)];
}

// Closed-class words and contractions. The library has no usable entry for them (it even holds "IT", the noun, which
// "it" would otherwise match), and their part of speech does not depend on the sentence.
const PRONOUN = 'đại từ';
const AUX = 'trợ động từ';
const VERB = 'động từ';
type FunctionWord = { pos: string[]; vi: string; lemma?: string };
const MODAL = 'động từ khuyết thiếu';
const verbForm = (vi: string, lemma: string): FunctionWord => ({ pos: [VERB, AUX], vi, lemma });
const modal = (vi: string): FunctionWord => ({ pos: [MODAL], vi });
const contraction = (vi: string, lemma: string, pos: string[] = [AUX]): FunctionWord => ({ pos, vi, lemma });
const FUNCTION_WORDS: Record<string, FunctionWord> = {
  i: { pos: [PRONOUN], vi: 'tôi' }, you: { pos: [PRONOUN], vi: 'bạn' }, he: { pos: [PRONOUN], vi: 'anh ấy' },
  she: { pos: [PRONOUN], vi: 'cô ấy' }, it: { pos: [PRONOUN], vi: 'nó' }, we: { pos: [PRONOUN], vi: 'chúng tôi' },
  they: { pos: [PRONOUN], vi: 'họ' }, me: { pos: [PRONOUN], vi: 'tôi' }, him: { pos: [PRONOUN], vi: 'anh ấy' },
  us: { pos: [PRONOUN], vi: 'chúng tôi' }, them: { pos: [PRONOUN], vi: 'họ' },
  "i'm": contraction('tôi là', 'I am', [PRONOUN, VERB]), "you're": contraction('bạn là', 'you are', [PRONOUN, VERB]),
  "he's": contraction('anh ấy là / có', 'he is / has', [PRONOUN, VERB]), "she's": contraction('cô ấy là / có', 'she is / has', [PRONOUN, VERB]),
  "it's": contraction('nó là / có', 'it is / has', [PRONOUN, VERB]), "we're": contraction('chúng tôi là', 'we are', [PRONOUN, VERB]),
  "they're": contraction('họ là', 'they are', [PRONOUN, VERB]), "that's": contraction('đó là', 'that is', [PRONOUN, VERB]),
  "there's": contraction('có', 'there is', [PRONOUN, VERB]), "let's": contraction('chúng ta hãy', 'let us', [VERB]),
  "i'll": contraction('tôi sẽ', 'I will', [PRONOUN, AUX]), "you'll": contraction('bạn sẽ', 'you will', [PRONOUN, AUX]),
  "we'll": contraction('chúng ta sẽ', 'we will', [PRONOUN, AUX]), "they'll": contraction('họ sẽ', 'they will', [PRONOUN, AUX]),
  "i've": contraction('tôi đã', 'I have', [PRONOUN, AUX]), "you've": contraction('bạn đã', 'you have', [PRONOUN, AUX]),
  "we've": contraction('chúng ta đã', 'we have', [PRONOUN, AUX]), "they've": contraction('họ đã', 'they have', [PRONOUN, AUX]),
  "i'd": contraction('tôi đã / sẽ', 'I had / would', [PRONOUN, AUX]), "you'd": contraction('bạn đã / sẽ', 'you had / would', [PRONOUN, AUX]),
  am: verbForm('là / ở', 'be'), is: verbForm('là / ở', 'be'), are: verbForm('là / ở', 'be'), was: verbForm('đã là / ở', 'be'),
  were: verbForm('đã là / ở', 'be'), be: verbForm('là / ở', 'be'), been: verbForm('đã là / ở', 'be'), being: verbForm('đang là / ở', 'be'),
  have: verbForm('có / đã', 'have'), has: verbForm('có / đã', 'have'), had: verbForm('đã có / đã', 'have'), having: verbForm('đang có', 'have'),
  do: verbForm('làm', 'do'), does: verbForm('làm', 'do'), did: verbForm('đã làm', 'do'),
  can: modal('có thể'), could: modal('đã có thể / có thể'), will: modal('sẽ'), would: modal('sẽ / muốn'),
  shall: modal('sẽ'), should: modal('nên'), may: modal('có thể / được phép'), might: modal('có lẽ'), must: modal('phải'),
  "isn't": contraction('không phải là', 'is not'), "aren't": contraction('không phải là', 'are not'),
  "wasn't": contraction('đã không là', 'was not'), "weren't": contraction('đã không là', 'were not'),
  "hasn't": contraction('chưa / không có', 'has not'), "haven't": contraction('chưa / không có', 'have not'),
  "hadn't": contraction('đã chưa / không có', 'had not'), "don't": contraction('không', 'do not'),
  "doesn't": contraction('không', 'does not'), "didn't": contraction('đã không', 'did not'),
  "can't": contraction('không thể', 'cannot'), "won't": contraction('sẽ không', 'will not'),
  "wouldn't": contraction('sẽ không', 'would not'), "couldn't": contraction('đã không thể', 'could not'),
  "shouldn't": contraction('không nên', 'should not'),
};

const normaliseToken = (token: string) => token.toLowerCase().replace(/[\u2019\u2018]/g, "'").replace(/^[^a-z]+|[^a-z']+$/g, '');

const CONTRACTION_SUFFIXES: Array<[RegExp, string, string[]]> = [
  [/^(.+)n't$/, 'not', [AUX]],
  [/^(.+)'re$/, 'are', [AUX]],
  [/^(.+)'m$/, 'am', [AUX]],
  [/^(.+)'ll$/, 'will', [AUX]],
  [/^(.+)'ve$/, 'have', [AUX]],
  [/^(.+)'d$/, 'had / would', [AUX]],
  // "'s" is also the possessive ending ("John's"), so it is only read as is/has after words that cannot be possessive.
  [/^(wh[a-z]+|here|there|that|this|let)'s$/, 'is / has', [AUX]],
];

// Contractions that the table above does not list ("mustn't", "what's", "who'll"...): name the pieces instead of guessing a
// meaning, e.g. lemma "must not".
function generalContraction(surface: string): WordGloss | undefined {
  for (const [pattern, expansion, pos] of CONTRACTION_SUFFIXES) {
    const base = surface.match(pattern)?.[1];
    if (base && /^[a-z]+$/.test(base)) return { pos, posKey: posKey(pos[0]), ipa: '', vi: '', lemma: `${base} ${expansion}` };
  }
  return undefined;
}

export function functionWordGloss(token: string): WordGloss | undefined {
  const surface = normaliseToken(token);
  const entry = FUNCTION_WORDS[surface];
  return entry ? { pos: entry.pos, posKey: posKey(entry.pos[0]), ipa: '', vi: entry.vi, lemma: entry.lemma ?? '' } : generalContraction(surface);
}

// An all-caps library entry ("IT", "TV") is an abbreviation; the lower-case word in a sentence is not that entry.
const isAbbreviationMismatch = (word: Word, token: string) =>
  word.lemma.length > 1 && word.lemma === word.lemma.toUpperCase() && /[A-Z]/.test(word.lemma) && token !== token.toUpperCase();

// `override` is the AI annotation made for this exact sentence at import time; it beats the library's single generic entry.
export function toGloss(word: Word | undefined, token: string, locale: 'us' | 'uk' = 'us', override?: LessonGloss): WordGloss | undefined {
  if (!override) {
    const fixed = functionWordGloss(token);
    if (fixed) {
      const stored = locale === 'us' ? word?.us || word?.uk : word?.uk || word?.us;
      const sameForm = word?.lemma.toLowerCase() === normaliseToken(token);
      return sameForm && !isPlaceholder(stored) ? { ...fixed, ipa: stored! } : fixed;
    }
    if (word && isAbbreviationMismatch(word, token.replace(/^[^A-Za-z]+|[^A-Za-z']+$/g, ''))) return undefined;
  }
  if (!word) {
    if (!override) return undefined;
    const pos = override.pos ? [override.pos] : [];
    return { pos, posKey: posKey(pos[0]), ipa: '', vi: override.vi, lemma: '' };
  }
  const surface = token.toLowerCase().replace(/^[^a-z]+|[^a-z']+$/g, '');
  const sameForm = word.lemma.toLowerCase() === surface;
  const ipa = locale === 'us' ? word.us || word.uk : word.uk || word.us;
  const pos = override?.pos ? [override.pos] : posLabels(word.pos);
  const gloss: WordGloss = {
    pos,
    posKey: posKey(pos[0]),
    ipa: sameForm && !isPlaceholder(ipa) ? ipa : '',
    vi: override?.vi || (isPlaceholder(word.vi) ? '' : firstSense(word.vi)),
    lemma: sameForm ? '' : word.lemma,
  };
  return gloss.pos.length || gloss.ipa || gloss.vi ? gloss : undefined;
}
