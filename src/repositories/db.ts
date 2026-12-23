import Dexie, { type EntityTable } from 'dexie';
import type { CambridgeSense } from '../domain/cambridgeEnrichment';
import { mergeLearningContent, type GeneratedLearning } from '../domain/contentMerge';
import type { FsrsMemory } from '../domain/scheduler';
export type Word = { id: string; lemma: string; cefr: string; pos: string; vi: string; definition?: string; uk: string; us: string; ukAudio?: string; usAudio?: string; example: string; exampleVi: string; usage?: string; context?: string; examples?: Array<{ en: string; vi: string }>; senses?: CambridgeSense[]; source?: string; visualUrl?: string; visualAlt?: string };
export type Review = { id: string; wordId: string; dueAt: number; reps: number; lapses: number; intervalDays: number; fsrs?: FsrsMemory };
export type ReviewLog = { id?: number; wordId: string; rating: string; reviewedAt: number; dueAt: number };
export type Setting = { key: string; value: unknown };
export type Deck = { id: string; name: string; kind: 'builtin' | 'personal'; createdAt: number };
export type DeckMembership = { id: string; deckId: string; wordId: string; addedAt: number; lessonId?: string; segmentId?: string };
class StudyDb extends Dexie {
  words!: EntityTable<Word,'id'>;
  reviews!: EntityTable<Review,'id'>;
  reviewLogs!: EntityTable<ReviewLog,'id'>;
  settings!: EntityTable<Setting,'key'>;
  decks!: EntityTable<Deck,'id'>;
  deckMemberships!: EntityTable<DeckMembership,'id'>;
  constructor(){
    super('vocab-study');
    this.version(1).stores({words:'id,lemma',reviews:'id,wordId,dueAt'});
    this.version(2).stores({words:'id,lemma,cefr',reviews:'id,wordId,dueAt',reviewLogs:'++id,wordId,reviewedAt',settings:'key'});
    this.version(3).stores({words:'id,lemma,cefr',reviews:'id,wordId,dueAt',reviewLogs:'++id,wordId,reviewedAt',settings:'key',decks:'id,kind',deckMemberships:'id,deckId,wordId,[deckId+wordId]'});
  }
}
export const db = new StudyDb();
export const OXFORD_DECK_ID = 'oxford-3000';
export const OXFORD_5000_DECK_ID = 'oxford-5000';
export const LISTENING_DECK_ID = 'listening-saved';
// Meaning/examples imported from Cambridge are reviewed by the user; bundled AI content must not overwrite them on startup.
export function hasCambridgeSenses(word: Pick<Word, 'senses'>): boolean {
  return Boolean(word.senses?.length);
}
function mergeGenerated(word: Word, generated?: GeneratedLearning): Word {
  return hasCambridgeSenses(word) ? word : mergeLearningContent(word, generated);
}
// Bump when the merge logic itself changes so already-seeded browsers re-merge once.
const CONTENT_MERGE_VERSION = 1;
const CONTENT_VERSION_KEY = 'content-merge-signature';
async function contentSignature(): Promise<string | null> {
  try {
    const response = await fetch('/data/learning-content.manifest.json', { cache: 'no-cache' });
    if (!response.ok) return null;
    return `${CONTENT_MERGE_VERSION}|${JSON.stringify(await response.json())}`;
  } catch { return null; }
}
type OxfordRecord = { id: string; lemma: string; cefr: string; pos: string; definition?: string };
export async function ensureSeed(){
  if(await db.words.count() < 3002) {
    const response = await fetch('/data/oxford-3000.json');
    const catalogue = response.ok ? await response.json() as OxfordRecord[] : [];
    const imported = catalogue.map(item => ({ id:item.id, lemma:item.lemma, cefr:item.cefr, pos:item.pos, vi:'Chưa có nghĩa tiếng Việt', uk:'—', us:'—', example:'Nội dung học đang được bổ sung.', exampleVi:'', source:'Oxford 3000' }));
    await db.words.bulkPut(imported);
  }
  const existing5kCount = await db.deckMemberships.where('deckId').equals(OXFORD_5000_DECK_ID).count();
  if (existing5kCount < 1994) {
    try {
      const response5k = await fetch('/data/oxford-5000.json');
      if (response5k.ok) {
        const catalogue5k = await response5k.json() as OxfordRecord[];
        const existingIds = new Set(await db.words.where('id').startsWith('oxford5k-').primaryKeys());
        const missing5k = catalogue5k
          .filter((item) => !existingIds.has(item.id))
          .map((item) => ({
            id: item.id,
            lemma: item.lemma,
            cefr: item.cefr,
            pos: item.pos,
            vi: 'Chưa có nghĩa tiếng Việt',
            ...(item.definition ? { definition: item.definition } : {}),
            uk: '—',
            us: '—',
            example: 'Nội dung học đang được bổ sung.',
            exampleVi: '',
            source: 'Oxford 5000',
          }));
        if (missing5k.length) await db.words.bulkPut(missing5k);
        await db.deckMemberships.bulkPut(
          catalogue5k.map((item) => ({
            id: `${OXFORD_5000_DECK_ID}:${item.id}`,
            deckId: OXFORD_5000_DECK_ID,
            wordId: item.id,
            addedAt: 1,
          })),
        );
      }
    } catch { /* Oxford 5000 expansion is optional offline. */ }
  }
  const legacyReview = await db.reviews.get('snowball-n');
  if (legacyReview && !(await db.reviews.get('oxford-snowball'))) await db.reviews.put({ ...legacyReview, id: 'oxford-snowball', wordId: 'oxford-snowball' });
  await db.words.delete('snowball-n');
  await db.reviews.delete('snowball-n');
  // The 17MB content file is only parsed and merged when the manifest changed since the last successful merge.
  const signature = await contentSignature();
  const mergedSignature = (await db.settings.get(CONTENT_VERSION_KEY))?.value;
  const contentUpToDate = signature !== null && mergedSignature === signature;
  // A new URL per manifest version bypasses the PWA's stale-while-revalidate copy of the big data files.
  const versionQuery = signature ? `?v=${encodeURIComponent(signature)}` : '';
  let mergeFailed = false;
  if (!contentUpToDate) try {
    const response = await fetch(`/data/learning-content.json${versionQuery}`);
    if (response.ok) {
      const content = await response.json() as Array<{ id: string; status: string; definition?: string; example?: string; uk?: { ipa?: string; audio?: string }; us?: { ipa?: string; audio?: string }; oxfordAudio?: { uk?: string; us?: string }; cambridge?: { ipa?: { uk?: string; us?: string }; audio?: { uk?: string; us?: string } }; aiLearning?: GeneratedLearning }>;
      const updates = content.filter(item => item.uk?.ipa || item.us?.ipa || item.definition || item.aiLearning || item.oxfordAudio?.uk || item.oxfordAudio?.us || item.cambridge?.ipa?.uk || item.cambridge?.ipa?.us || item.cambridge?.audio?.uk || item.cambridge?.audio?.us);
      await db.transaction('rw', db.words, async () => { for (const item of updates) { const word = await db.words.get(item.id); if (word) { const merged = mergeGenerated(word, item.aiLearning); await db.words.put({ ...merged, uk: item.cambridge?.ipa?.uk || item.uk?.ipa || merged.uk, us: item.cambridge?.ipa?.us || item.us?.ipa || merged.us, ukAudio: item.cambridge?.audio?.uk || item.oxfordAudio?.uk || item.uk?.audio || merged.ukAudio, usAudio: item.cambridge?.audio?.us || item.oxfordAudio?.us || item.us?.audio || merged.usAudio, definition: item.definition || merged.definition, example: item.example || merged.example, usage: item.aiLearning?.usage || merged.usage, context: item.aiLearning?.context || merged.context, examples: hasCambridgeSenses(word) ? word.examples : item.aiLearning?.examples || merged.examples }); } } });
    } else mergeFailed = true;
  } catch { mergeFailed = true; /* Pronunciation enrichment is optional and may be offline. */ }
  if (!contentUpToDate) try {
    const response = await fetch(`/data/ai-learning-content.json${versionQuery}`);
    if (response.ok) {
      const generated = await response.json() as Array<{ id: string; aiLearning: GeneratedLearning }>;
      await db.transaction('rw', db.words, async () => { for (const item of generated) { const word = await db.words.get(item.id); if (word) { const merged = mergeGenerated(word, item.aiLearning); await db.words.put({ ...merged, usage: item.aiLearning.usage || merged.usage, context: item.aiLearning.context || merged.context, examples: hasCambridgeSenses(word) ? word.examples : item.aiLearning.examples || merged.examples }); } } });
    } else mergeFailed = true;
  } catch { mergeFailed = true; /* AI learning enrichment is optional and may be offline. */ }
  if (!contentUpToDate && !mergeFailed && signature) await db.settings.put({ key: CONTENT_VERSION_KEY, value: signature });
  const now = Date.now();
  await db.decks.bulkPut([
    { id: OXFORD_DECK_ID, name: 'Oxford 3000', kind: 'builtin', createdAt: 0 },
    { id: OXFORD_5000_DECK_ID, name: 'Oxford 5000', kind: 'builtin', createdAt: 1 },
    { id: LISTENING_DECK_ID, name: 'Từ từ bài nghe', kind: 'personal', createdAt: now },
  ]);
  const oxfordWords = await db.words.filter((word) => word.source === 'Oxford 3000' || (word.id.startsWith('oxford-') && !word.id.startsWith('oxford5k-'))).primaryKeys();
  const existingOxfordMemberships = new Set(
    (await db.deckMemberships.where('deckId').equals(OXFORD_DECK_ID).toArray()).map((membership) => membership.wordId),
  );
  const missingOxfordMemberships = oxfordWords
    .filter((wordId) => !existingOxfordMemberships.has(wordId))
    .map((wordId) => ({ id: `${OXFORD_DECK_ID}:${wordId}`, deckId: OXFORD_DECK_ID, wordId, addedAt: 0 }));
  if (missingOxfordMemberships.length) await db.deckMemberships.bulkPut(missingOxfordMemberships);
  const abandonedQueuedReviews = await db.reviews.filter(review => review.reps === 0 && !review.fsrs).primaryKeys();
  if (abandonedQueuedReviews.length) await db.reviews.bulkDelete(abandonedQueuedReviews);
}
