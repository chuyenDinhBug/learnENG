import {
  db,
  LISTENING_DECK_ID,
  type DeckMembership,
  type Word,
} from '../../repositories/db';

export type DictationWordContext = {
  lessonId: string;
  segmentId: string;
  sentence: string;
};

const irregularLemmas: Record<string, string> = {
  am: 'be',
  are: 'be',
  is: 'be',
  was: 'be',
  were: 'be',
  been: 'be',
  did: 'do',
  done: 'do',
  had: 'have',
  has: 'have',
  went: 'go',
  gone: 'go',
  got: 'get',
  gotten: 'get',
  made: 'make',
  took: 'take',
  taken: 'take',
  saw: 'see',
  seen: 'see',
  thought: 'think',
  taught: 'teach',
  children: 'child',
  people: 'person',
  men: 'man',
  women: 'woman',
  better: 'good',
  best: 'good',
};

export function normalizeLookupToken(value: string): string {
  return value.toLocaleLowerCase().replace(/^[^a-z]+|[^a-z']+$/g, '');
}

export function lemmaCandidates(value: string): string[] {
  const token = normalizeLookupToken(value);
  if (!token) return [];
  const candidates = [token];
  if (irregularLemmas[token]) candidates.push(irregularLemmas[token]);
  if (token.endsWith("'s")) candidates.push(token.slice(0, -2));
  if (token.endsWith('ies') && token.length > 3) candidates.push(`${token.slice(0, -3)}y`);
  if (token.endsWith('ing') && token.length > 4) {
    const stem = token.slice(0, -3);
    candidates.push(stem, `${stem}e`);
    if (stem.length > 2 && stem.at(-1) === stem.at(-2)) candidates.push(stem.slice(0, -1));
  }
  if (token.endsWith('ed') && token.length > 3) {
    const stem = token.slice(0, -2);
    candidates.push(stem, `${stem}e`);
    if (stem.endsWith('i')) candidates.push(`${stem.slice(0, -1)}y`);
    if (stem.length > 2 && stem.at(-1) === stem.at(-2)) candidates.push(stem.slice(0, -1));
  }
  if (token.endsWith('es') && token.length > 3) candidates.push(token.slice(0, -2));
  if (token.endsWith('s') && token.length > 2) candidates.push(token.slice(0, -1));
  return [...new Set(candidates.filter(Boolean))];
}

export async function lookupDictationWord(value: string): Promise<Word | undefined> {
  for (const candidate of lemmaCandidates(value)) {
    const exact = await db.words.where('lemma').equalsIgnoreCase(candidate).first();
    if (exact) return exact;
  }
  return undefined;
}

function customWord(value: string, context: DictationWordContext): Word {
  const lemma = normalizeLookupToken(value);
  return {
    id: `personal-${lemma.replace(/[^a-z0-9]+/g, '-')}`,
    lemma,
    cefr: 'Tự chọn',
    pos: 'chưa xác định',
    vi: 'Chưa có nghĩa tiếng Việt',
    definition: 'Từ được lưu từ một bài luyện nghe.',
    uk: '—',
    us: '—',
    example: context.sentence,
    exampleVi: '',
    source: 'Từ bài nghe',
  };
}

export async function saveDictationWord(
  value: string,
  context: DictationWordContext,
): Promise<{ word: Word; membership: DeckMembership; added: boolean }> {
  const word = (await lookupDictationWord(value)) ?? customWord(value, context);
  if (!(await db.words.get(word.id))) await db.words.put(word);
  const id = `${LISTENING_DECK_ID}:${word.id}`;
  const existing = await db.deckMemberships.get(id);
  const membership: DeckMembership = existing ?? {
    id,
    deckId: LISTENING_DECK_ID,
    wordId: word.id,
    addedAt: Date.now(),
    lessonId: context.lessonId,
    segmentId: context.segmentId,
  };
  if (!existing) await db.deckMemberships.put(membership);
  return { word, membership, added: !existing };
}

export async function isDictationWordSaved(wordId: string): Promise<boolean> {
  return Boolean(await db.deckMemberships.get(`${LISTENING_DECK_ID}:${wordId}`));
}
