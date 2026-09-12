# Bổ sung nghĩa Cambridge (batch prompt + import JSON) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho phép lọc các từ chưa đủ nghĩa/ví dụ trong Kho từ theo deck + level, sinh prompt tiếng Việt để chạy ở chatbot ngoài (dựa trên dictionary.cambridge.org), rồi dán JSON kết quả về để app ghi đè `vi` + `examples` + `senses` trong Dexie.

**Architecture:** Thêm domain module thuần (`src/domain/cambridgeEnrichment.ts`) chứa filter, prompt builder, parser và import/flatten logic — toàn bộ có thể unit-test không cần DOM. Thêm repository (`src/features/enrichments/cambridgeRepository.ts`) làm nhiệm vụ persist qua Dexie. Thêm panel React (`CambridgeEnrichmentPanel`) nhúng vào trang Catalogue; `Catalogue` truyền danh sách từ ứng viên (deck + level) và `App` cung cấp callback refresh.

**Tech Stack:** Vite + React 19 + TypeScript, Dexie (`db.words`), vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/specs/2026-09-12-cambridge-enrichment-design.md`

## Global Constraints

- UI copy tiếng Việt (như toàn bộ app hiện tại).
- Không thêm thư viện mới; không thêm index Dexie; không đổi `word.cefr`; không đụng `reviews`/tiến độ FSRS.
- Code không được thêm comment trừ khi được yêu cầu.
- Test nằm trong `tests/unit/`, dùng vitest (`describe`/`it`/`expect`).
- Command kiểm tra: `npx vitest run <file>` cho từng file; `npm test` chạy toàn bộ; `npm run build` chạy `tsc && vite build` để typecheck.
- Follow pattern thư mục sẵn có (`src/features/<feature>/`, `src/domain/`).

---

### Task 1: Domain — types, filter pending words, flatten senses

**Files:**
- Create: `src/domain/cambridgeEnrichment.ts`
- Create: `tests/unit/cambridgeEnrichment.test.ts`

**Interfaces:**
- Produces (Task 2, 3 dùng):
  - `export const MISSING_VI_PLACEHOLDER = 'Chưa có nghĩa tiếng Việt'`
  - `export const DEFAULT_BATCH_SIZE = 100`
  - `export const MAX_BATCH_SIZE = 300`
  - `export type CambridgeSense = { id: number; cefr: string; senseEn: string; vi: string; examples: Array<{ en: string; vi: string }> }`
  - `export type WordLike = { id: string; vi?: string; example?: string; exampleVi?: string; examples?: Array<{ en: string; vi: string }> }`
  - `export function isMissingMeaning(word: Pick<WordLike, 'vi'>): boolean`
  - `export function isMissingExamples(word: WordLike): boolean`
  - `export function isMissingContent(word: WordLike): boolean`
  - `export function filterPendingWords<T extends WordLike>(words: T[], batchSize: number): T[]`
  - `export function flattenSenses(senses: CambridgeSense[]): { vi: string; examples: Array<{ en: string; vi: string }> }`

- [ ] **Step 1: Viết test fail**

`tests/unit/cambridgeEnrichment.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  filterPendingWords,
  flattenSenses,
  isMissingContent,
  isMissingExamples,
  isMissingMeaning,
  MISSING_VI_PLACEHOLDER,
} from '../../src/domain/cambridgeEnrichment';

const baseWord = (overrides: Record<string, unknown> = {}) => ({
  id: 'oxford-3000.0067',
  lemma: 'abandon',
  vi: MISSING_VI_PLACEHOLDER,
  example: 'Nội dung học đang được bổ sung.',
  exampleVi: '',
  examples: [],
  ...overrides,
});

describe('cambridge enrichment filter', () => {
  it('flags words with placeholder meaning', () => {
    expect(isMissingMeaning(baseWord())).toBe(true);
    expect(isMissingMeaning({ id: 'x', vi: 'từ bỏ' })).toBe(false);
  });

  it('flags words without any bilingual example', () => {
    expect(isMissingExamples(baseWord())).toBe(true);
    expect(isMissingExamples({ id: 'x', examples: [{ en: 'a', vi: 'b' }] })).toBe(false);
    expect(isMissingExamples({ id: 'x', example: 'a', exampleVi: 'b' })).toBe(false);
    expect(isMissingExamples({ id: 'x', examples: [{ en: 'a', vi: '' }] })).toBe(true);
  });

  it('combines meaning and example criteria', () => {
    expect(isMissingContent(baseWord())).toBe(true);
    expect(isMissingContent({ id: 'x', vi: 'từ bỏ', examples: [{ en: 'a', vi: 'b' }] })).toBe(false);
  });

  it('returns only pending words up to batch size', () => {
    const words = [
      baseWord({ id: '1' }),
      { id: '2', vi: 'đủ', examples: [{ en: 'a', vi: 'b' }] },
      baseWord({ id: '3' }),
    ];
    expect(filterPendingWords(words, 2).map(word => word.id)).toEqual(['1', '3']);
    expect(filterPendingWords(words, 1).map(word => word.id)).toEqual(['1']);
  });

  it('flattens a single sense without numbering', () => {
    expect(flattenSenses([
      { id: 1, cefr: 'B2', senseEn: 'x', vi: 'từ bỏ', examples: [{ en: 'a', vi: 'a1' }] },
    ])).toEqual({ vi: 'từ bỏ', examples: [{ en: 'a', vi: 'a1' }] });
  });

  it('numbers senses when a word has multiple meanings', () => {
    const flattened = flattenSenses([
      { id: 1, cefr: 'B2', senseEn: 'x', vi: 'từ bỏ', examples: [{ en: 'a', vi: 'a1' }] },
      { id: 2, cefr: 'B1', senseEn: 'y', vi: 'bỏ dở', examples: [] },
    ]);
    expect(flattened.vi).toBe('1. từ bỏ; 2. bỏ dở');
    expect(flattened.examples).toEqual([{ en: 'a', vi: 'a1' }]);
  });
});
```

- [ ] **Step 2: Chạy test để xác nhận fail**

Run: `npx vitest run tests/unit/cambridgeEnrichment.test.ts`
Expected: FAIL — module `cambridgeEnrichment` không tồn tại (`Cannot find module`).

- [ ] **Step 3: Triển khai tối thiểu**

`src/domain/cambridgeEnrichment.ts`:

```ts
export const MISSING_VI_PLACEHOLDER = 'Chưa có nghĩa tiếng Việt';
export const DEFAULT_BATCH_SIZE = 100;
export const MAX_BATCH_SIZE = 300;

export type CambridgeSense = { id: number; cefr: string; senseEn: string; vi: string; examples: Array<{ en: string; vi: string }> };

export type WordLike = {
  id: string;
  vi?: string;
  example?: string;
  exampleVi?: string;
  examples?: Array<{ en: string; vi: string }>;
};

export function isMissingMeaning(word: Pick<WordLike, 'vi'>): boolean {
  return !word.vi || word.vi === MISSING_VI_PLACEHOLDER;
}

export function isMissingExamples(word: WordLike): boolean {
  const hasBilingualExample = (word.examples ?? []).some(example => Boolean(example.en?.trim() && example.vi?.trim()));
  const hasSingleExamplePair = Boolean(word.example?.trim() && word.exampleVi?.trim());
  return !hasBilingualExample && !hasSingleExamplePair;
}

export function isMissingContent(word: WordLike): boolean {
  return isMissingMeaning(word) || isMissingExamples(word);
}

export function filterPendingWords<T extends WordLike>(words: T[], batchSize: number): T[] {
  return words.filter(isMissingContent).slice(0, Math.max(1, Math.floor(batchSize)));
}

export function flattenSenses(senses: CambridgeSense[]): { vi: string; examples: Array<{ en: string; vi: string }> } {
  const examples = senses.flatMap(sense => sense.examples ?? []);
  const vi = senses.length === 1 ? senses[0].vi : senses.map((sense, index) => `${index + 1}. ${sense.vi}`).join('; ');
  return { vi, examples };
}
```

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `npx vitest run tests/unit/cambridgeEnrichment.test.ts`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add src/domain/cambridgeEnrichment.ts tests/unit/cambridgeEnrichment.test.ts
git commit -m "feat: add cambridge enrichment filter and flatten helpers"
```

---

### Task 2: Domain — prompt builder

**Files:**
- Modify: `src/domain/cambridgeEnrichment.ts`
- Modify: `tests/unit/cambridgeEnrichment.test.ts`

**Interfaces:**
- Consumes: type `WordLike` (Task 1).
- Produces:
  - `export type CambridgeWordInput = { id: string; lemma: string; pos: string; cefr: string; cambridgeUrl: string }`
  - `export function buildCambridgePrompt(words: CambridgeWordInput[]): string`

- [ ] **Step 1: Viết test fail (append vào file test hiện có)**

```ts
describe('buildCambridgePrompt', () => {
  it('embeds id, lemma, pos, cefr and cambridge url for every word', () => {
    const prompt = buildCambridgePrompt([
      { id: 'oxford-3000.0067', lemma: 'abandon', pos: 'verb', cefr: 'B2', cambridgeUrl: 'https://dictionary.cambridge.org/dictionary/english/abandon' },
    ]);
    expect(prompt).toContain('oxford-3000.0067');
    expect(prompt).toContain('"lemma": "abandon"');
    expect(prompt).toContain('"pos": "verb"');
    expect(prompt).toContain('"cefr": "B2"');
    expect(prompt).toContain('https://dictionary.cambridge.org/dictionary/english/abandon');
  });

  it('instructs a single valid JSON array output', () => {
    const prompt = buildCambridgePrompt([]);
    expect(prompt).toContain('JSON array');
    expect(prompt).toContain('not-found');
    expect(prompt).toContain('cefr');
  });

  it('includes every lemma of the batch', () => {
    const words = ['abandon', 'accept', 'access'].map((lemma, index) => ({
      id: `oxford-3000.0${index}`,
      lemma,
      pos: 'noun',
      cefr: 'A2',
      cambridgeUrl: `https://dictionary.cambridge.org/dictionary/english/${lemma}`,
    }));
    const prompt = buildCambridgePrompt(words);
    for (const word of words) expect(prompt).toContain(word.lemma);
  });
});
```

Add `buildCambridgePrompt` to the import list at the top of the test file.

- [ ] **Step 2: Chạy test để xác nhận fail**

Run: `npx vitest run tests/unit/cambridgeEnrichment.test.ts -t buildCambridgePrompt`
Expected: FAIL — `buildCambridgePrompt is not a function` / not exported.

- [ ] **Step 3: Triển khai `buildCambridgePrompt`**

Append vào `src/domain/cambridgeEnrichment.ts`:

```ts
export type CambridgeWordInput = { id: string; lemma: string; pos: string; cefr: string; cambridgeUrl: string };

export function buildCambridgePrompt(words: CambridgeWordInput[]): string {
  const wordList = JSON.stringify(words, null, 2);
  return [
    'Bạn là biên tập viên dịch từ điển. Làm việc hoàn toàn theo dictionary.cambridge.org — mỗi từ có link Cambridge cho sẵn. Với mỗi từ:',
    '1. Mở link Cambridge, liệt kê TẤT CẢ các nghĩa (sense) phù hợp với POS đã cho, theo đúng thứ tự trang Cambridge.',
    '2. Mỗi nghĩa ghi: id (số 1, 2, 3...), cefr (thẻ trình độ A1–C2 hiển thị trên trang), senseEn (nghĩa viết lại ngắn theo Cambridge), vi (bản dịch tiếng Việt tự nhiên).',
    '3. Với MỖI nghĩa, lấy tối đa 2 ví dụ ngắn từ trang Cambridge đúng nghĩa đó và dịch sang tiếng Việt (fields en / vi). Nếu trang không có đủ ví dụ cho nghĩa đó thì để mảng rỗng.',
    '4. KHÔNG bịa nghĩa hoặc ví dụ. Nếu từ không có trong Cambridge, trả record: { "id": "...", "lemma": "...", "status": "not-found" }.',
    '5. Bắt buộc trả về DUY NHẤT một JSON array hợp lệ (không markdown, không prose, không comment), giữ nguyên id/lemma, không thêm/sót từ so với danh sách gửi vào.',
    '6. Kiểm định: sau 5–8 từ đầu, nếu format chưa đúng hãy dừng và tự sửa cả phản hồi trước khi tiếp tục.',
    '',
    'Danh sách từ (mỗi từ mang pos + level Oxford + link Cambridge):',
    '```json',
    wordList,
    '```',
    '',
    'Chỉ trả về mảng JSON theo cấu trúc: [ { "id": "...", "lemma": "...", "senses": [ { "id": 1, "cefr": "B2", "senseEn": "...", "vi": "...", "examples": [ { "en": "...", "vi": "..." } ] } ] } ]',
  ].join('\n');
}
```

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `npx vitest run tests/unit/cambridgeEnrichment.test.ts`
Expected: PASS (10 tests).

- [ ] **Step 5: Commit**

```bash
git add src/domain/cambridgeEnrichment.ts tests/unit/cambridgeEnrichment.test.ts
git commit -m "feat: build cambridge enrichment prompt"
```

---

### Task 3: Domain — parse + import JSON với validate & flatten

**Files:**
- Modify: `src/domain/cambridgeEnrichment.ts`
- Modify: `tests/unit/cambridgeEnrichment.test.ts`

**Interfaces:**
- Consumes: `flattenSenses`, `CambridgeSense` (Task 1).
- Produces (Task 5 dùng):
  - `export type CambridgeImportRecord = { id: string; lemma?: string; status?: 'not-found'; senses?: CambridgeSense[] }`
  - `export type CambridgeEnrichedWord<T extends WordLike> = T & { vi: string; senses: CambridgeSense[]; examples: Array<{ en: string; vi: string }>; example: string; exampleVi: string }`
  - `export type CambridgeImportResult<T extends WordLike> = { imported: number; notFound: number; skippedInvalid: Array<{ id: string; reason: string }>; updated: CambridgeEnrichedWord<T>[] }`
  - `export function parseCambridgeImport(json: string): CambridgeImportRecord[]` — ném `Error` nếu JSON lỗi hoặc không phải mảng.
  - `export function importCambridgeRecords<T extends WordLike>(records: CambridgeImportRecord[], existing: ReadonlyMap<string, T>): CambridgeImportResult<T>`

- [ ] **Step 1: Viết test fail (append vào file test hiện có)**

```ts
const sampleJson = `[
  { "id": "w1", "lemma": "abandon", "senses": [ { "id": 1, "cefr": "B2", "senseEn": "x", "vi": "từ bỏ", "examples": [ { "en": "a", "vi": "a-vi" } ] } ] },
  { "id": "w2", "lemma": "gone", "status": "not-found" },
  { "id": "w3", "lemma": "bad", "senses": [] }
]`;

describe('parseCambridgeImport', () => {
  it('parses a valid JSON array', () => {
    const records = parseCambridgeImport(sampleJson);
    expect(records).toHaveLength(3);
    expect(records[0].senses?.[0].vi).toBe('từ bỏ');
    expect(records[1].status).toBe('not-found');
    expect(records[2]).toMatchObject({ id: 'w3', senses: [] });
  });

  it('throws on invalid JSON', () => {
    expect(() => parseCambridgeImport('{ not json')).toThrow('JSON không hợp lệ');
  });

  it('throws when the top level is not an array', () => {
    expect(() => parseCambridgeImport('{"id":"w1"}')).toThrow('JSON phải là một mảng');
  });
});

describe('importCambridgeRecords', () => {
  const existing = new Map<string, { id: string; vi: string; example: string; exampleVi: string; examples: Array<{ en: string; vi: string }> }>([
    ['w1', { id: 'w1', vi: 'Chưa có nghĩa tiếng Việt', example: '', exampleVi: '', examples: [] }],
    ['w3', { id: 'w3', vi: 'Chưa có nghĩa tiếng Việt', example: '', exampleVi: '', examples: [] }],
    ['w4', { id: 'w4', vi: 'đủ', example: '', exampleVi: '', examples: [{ en: 'a', vi: 'b' }] }],
  ]);

  it('imports valid records and reports not-found separately', () => {
    const result = importCambridgeRecords(parseCambridgeImport(sampleJson), existing);
    expect(result.imported).toBe(1);
    expect(result.notFound).toBe(1);
    expect(result.skippedInvalid).toEqual([{ id: 'w3', reason: 'thiếu senses' }]);
  });

  it('overwrites vi and examples while keeping existing word fields', () => {
    const [updated] = importCambridgeRecords(parseCambridgeImport(sampleJson), existing).updated;
    expect(updated).toMatchObject({ id: 'w1', vi: 'từ bỏ', example: 'a', exampleVi: 'a-vi' });
    expect(updated.senses[0].cefr).toBe('B2');
    expect(updated.examples).toEqual([{ en: 'a', vi: 'a-vi' }]);
  });

  it('skips unknown ids', () => {
    const result = importCambridgeRecords(
      [{ id: 'zzz', senses: [{ id: 1, cefr: 'A1', senseEn: 'x', vi: 'v', examples: [] }] }],
      existing,
    );
    expect(result.imported).toBe(0);
    expect(result.skippedInvalid[0].reason).toBe('id không tồn tại');
  });

  it('rejects senses with empty vi or malformed examples', () => {
    const records = [
      { id: 'w1', senses: [{ id: 1, cefr: 'A1', senseEn: 'x', vi: '', examples: [] }] },
      { id: 'w1', senses: [{ id: 1, cefr: 'A1', senseEn: 'x', vi: 'v', examples: [{ en: '', vi: 'x' }] }] },
    ];
    const result = importCambridgeRecords(records, existing);
    expect(result.imported).toBe(0);
    expect(result.skippedInvalid[0].reason).toContain('sense không hợp lệ');
  });

  it('uses the last record when ids are duplicated', () => {
    const result = importCambridgeRecords([
      { id: 'w1', senses: [{ id: 1, cefr: 'A1', senseEn: 'x', vi: 'cũ', examples: [] }] },
      { id: 'w1', senses: [{ id: 1, cefr: 'A2', senseEn: 'y', vi: 'mới', examples: [] }] },
    ], existing);
    expect(result.imported).toBe(1);
    expect(result.updated[0].vi).toBe('mới');
  });

  it('numbers senses when a word has multiple meanings', () => {
    const result = importCambridgeRecords([{
      id: 'w1',
      senses: [
        { id: 1, cefr: 'B2', senseEn: 'x', vi: 'từ bỏ', examples: [{ en: 'a', vi: 'a1' }] },
        { id: 2, cefr: 'B1', senseEn: 'y', vi: 'bỏ dở', examples: [{ en: 'b', vi: 'b1' }] },
      ],
    }], existing);
    expect(result.updated[0].vi).toBe('1. từ bỏ; 2. bỏ dở');
    expect(result.updated[0].examples).toHaveLength(2);
  });

  it('accepts senses with empty examples', () => {
    const result = importCambridgeRecords([
      { id: 'w4', senses: [{ id: 1, cefr: 'A1', senseEn: 'x', vi: 'nghĩa mới', examples: [] }] },
    ], existing);
    expect(result.imported).toBe(1);
    expect(result.updated[0].vi).toBe('nghĩa mới');
  });
});
```

Add `importCambridgeRecords` and `parseCambridgeImport` to the import list at the top of the test file.

- [ ] **Step 2: Chạy test để xác nhận fail**

Run: `npx vitest run tests/unit/cambridgeEnrichment.test.ts -t "parseCambridgeImport|importCambridgeRecords"`
Expected: FAIL — functions not exported.

- [ ] **Step 3: Triển khai parse + import**

Append vào `src/domain/cambridgeEnrichment.ts`:

```ts
export type CambridgeImportRecord = { id: string; lemma?: string; status?: 'not-found'; senses?: CambridgeSense[] };

export type CambridgeEnrichedWord<T extends WordLike> = T & {
  vi: string;
  senses: CambridgeSense[];
  examples: Array<{ en: string; vi: string }>;
  example: string;
  exampleVi: string;
};

export type CambridgeImportResult<T extends WordLike> = {
  imported: number;
  notFound: number;
  skippedInvalid: Array<{ id: string; reason: string }>;
  updated: CambridgeEnrichedWord<T>[];
};

export function parseCambridgeImport(json: string): CambridgeImportRecord[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error('JSON không hợp lệ');
  }
  if (!Array.isArray(parsed)) throw new Error('JSON phải là một mảng');
  return parsed.filter((record): record is CambridgeImportRecord => Boolean(record) && typeof record === 'object' && typeof (record as CambridgeImportRecord).id === 'string');
}

function validSense(sense: unknown): sense is CambridgeSense {
  if (!sense || typeof sense !== 'object') return false;
  const candidate = sense as Partial<CambridgeSense>;
  if (typeof candidate.vi !== 'string' || !candidate.vi.trim()) return false;
  if (!Array.isArray(candidate.examples)) return false;
  return candidate.examples.every(example => Boolean(example && typeof example === 'object' && typeof example.en === 'string' && example.en.trim() && typeof example.vi === 'string' && example.vi.trim()));
}

export function importCambridgeRecords<T extends WordLike>(
  records: CambridgeImportRecord[],
  existing: ReadonlyMap<string, T>,
): CambridgeImportResult<T> {
  const lastById = new Map<string, CambridgeImportRecord>();
  for (const record of records) lastById.set(record.id, record);
  const result: CambridgeImportResult<T> = { imported: 0, notFound: 0, skippedInvalid: [], updated: [] };
  for (const record of lastById.values()) {
    if (record.status === 'not-found') {
      result.notFound += 1;
      continue;
    }
    const word = existing.get(record.id);
    if (!word) {
      result.skippedInvalid.push({ id: record.id, reason: 'id không tồn tại' });
      continue;
    }
    if (!record.senses || record.senses.length === 0) {
      result.skippedInvalid.push({ id: record.id, reason: 'thiếu senses' });
      continue;
    }
    if (!record.senses.every(validSense)) {
      result.skippedInvalid.push({ id: record.id, reason: 'sense không hợp lệ (thiếu vi hoặc examples sai)' });
      continue;
    }
    const { vi, examples } = flattenSenses(record.senses);
    const first = examples[0];
    result.updated.push({
      ...word,
      vi,
      senses: record.senses,
      examples,
      example: first?.en ?? word.example ?? '',
      exampleVi: first?.vi ?? word.exampleVi ?? '',
    });
  }
  result.imported = result.updated.length;
  return result;
}
```

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `npx vitest run tests/unit/cambridgeEnrichment.test.ts`
Expected: PASS (18 tests).

- [ ] **Step 5: Commit**

```bash
git add src/domain/cambridgeEnrichment.ts tests/unit/cambridgeEnrichment.test.ts
git commit -m "feat: parse and import cambridge enrichment JSON"
```

---

### Task 4: Data model — thêm `senses` vào Word + repository persist

**Files:**
- Modify: `src/repositories/db.ts`
- Create: `src/features/enrichments/cambridgeRepository.ts`

**Interfaces:**
- Consumes: `CambridgeSense` (Task 1).
- Produces (Task 5 dùng):
  - `Word` có thêm `senses?: CambridgeSense[]`.
  - `export async function saveCambridgeEnrichment(updated: Word[]): Promise<void>`

- [ ] **Step 1: Sửa type `Word` trong `src/repositories/db.ts`**

`src/repositories/db.ts` hiện tại:

```ts
import Dexie, { type EntityTable } from 'dexie';
```

Thay dòng đầu bằng:

```ts
import Dexie, { type EntityTable } from 'dexie';
import type { CambridgeSense } from '../domain/cambridgeEnrichment';
```

Sửa dòng khai báo `Word`:

```ts
export type Word = { id: string; lemma: string; cefr: string; pos: string; vi: string; definition?: string; uk: string; us: string; ukAudio?: string; usAudio?: string; example: string; exampleVi: string; usage?: string; context?: string; examples?: Array<{ en: string; vi: string }>; senses?: CambridgeSense[]; source?: string; visualUrl?: string; visualAlt?: string };
```

- [ ] **Step 2: Tạo `src/features/enrichments/cambridgeRepository.ts`**

```ts
import { db, type Word } from '../../repositories/db';

export async function saveCambridgeEnrichment(updated: Word[]): Promise<void> {
  await db.words.bulkPut(updated);
}
```

- [ ] **Step 3: Verify typecheck**

Run: `npx tsc --noEmit`
Expected: PASS, không báo lỗi.

- [ ] **Step 4: Commit**

```bash
git add src/repositories/db.ts src/features/enrichments/cambridgeRepository.ts
git commit -m "feat: add senses field and cambridge repository"
```

---

### Task 5: Panel React + wiring Catalogue/App + styles + component test

**Files:**
- Create: `src/features/enrichments/CambridgeEnrichmentPanel.tsx`
- Create: `tests/unit/cambridgeEnrichmentPanel.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/styles.css`

**Interfaces:**
- Consumes: `filterPendingWords`, `buildCambridgePrompt`, `parseCambridgeImport`, `importCambridgeRecords`, `isMissingContent`, `DEFAULT_BATCH_SIZE`, `MAX_BATCH_SIZE` (domains Task 1–3); `cambridgeUrl` (existing `src/features/enrichments/cambridgeProvider.ts`); `saveCambridgeEnrichment` (Task 4).
- Produces:
  - `CambridgeEnrichmentPanel({ candidates: Word[]; allWords: Word[]; onRefresh: () => Promise<void> })`
  - `Catalogue` nhận thêm prop `onRefreshWords: () => Promise<void>`.

- [ ] **Step 1: Viết component test fail**

`tests/unit/cambridgeEnrichmentPanel.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { CambridgeEnrichmentPanel } from '../../src/features/enrichments/CambridgeEnrichmentPanel';
import { MISSING_VI_PLACEHOLDER } from '../../src/domain/cambridgeEnrichment';

const word = (id: string, lemma: string, overrides: Record<string, unknown> = {}) => ({
  id,
  lemma,
  cefr: 'B2',
  pos: 'verb',
  vi: MISSING_VI_PLACEHOLDER,
  uk: '—',
  us: '—',
  example: 'Nội dung học đang được bổ sung.',
  exampleVi: '',
  ...overrides,
});

describe('CambridgeEnrichmentPanel', () => {
  it('generates a prompt that lists only pending words', async () => {
    const words = [
      word('oxford-3000.0067', 'abandon'),
      word('oxford-3000.0068', 'accept', { vi: 'chấp nhận', example: 'a', exampleVi: 'b' }),
    ];
    render(
      <CambridgeEnrichmentPanel
        candidates={words}
        allWords={words}
        onRefresh={async () => undefined}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Tạo prompt' }));
    const prompt = screen.getByLabelText('Prompt') as HTMLTextAreaElement;
    expect(prompt.value).toContain('abandon');
    expect(prompt.value).not.toContain('accept');
  });

  it('shows an error when pasted JSON is invalid', async () => {
    const words = [word('oxford-3000.0067', 'abandon')];
    render(
      <CambridgeEnrichmentPanel
        candidates={words}
        allWords={words}
        onRefresh={async () => undefined}
      />,
    );
    const json = screen.getByLabelText('JSON kết quả');
    await userEvent.click(json);
    await userEvent.paste('{broken json');
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('JSON không hợp lệ')).toBeInTheDocument();
  });
});
```

- [ ] **Step 2: Chạy test để xác nhận fail**

Run: `npx vitest run tests/unit/cambridgeEnrichmentPanel.test.tsx`
Expected: FAIL — không tìm thấy module `CambridgeEnrichmentPanel`.

- [ ] **Step 3: Tạo `src/features/enrichments/CambridgeEnrichmentPanel.tsx`**

```tsx
import { useMemo, useState } from 'react';
import { type Word } from '../../repositories/db';
import {
  buildCambridgePrompt,
  DEFAULT_BATCH_SIZE,
  filterPendingWords,
  importCambridgeRecords,
  isMissingContent,
  MAX_BATCH_SIZE,
  parseCambridgeImport,
} from '../../domain/cambridgeEnrichment';
import { cambridgeUrl } from './cambridgeProvider';
import { saveCambridgeEnrichment } from './cambridgeRepository';

type Report = {
  ok: boolean;
  imported?: number;
  notFound?: number;
  skippedInvalid?: Array<{ id: string; reason: string }>;
  message?: string;
};

type Props = {
  candidates: Word[];
  allWords: Word[];
  onRefresh: () => Promise<void>;
};

export function CambridgeEnrichmentPanel({ candidates, allWords, onRefresh }: Props) {
  const [batchSize, setBatchSize] = useState(DEFAULT_BATCH_SIZE);
  const [prompt, setPrompt] = useState('');
  const [json, setJson] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const pendingCount = useMemo(() => candidates.filter(isMissingContent).length, [candidates]);

  const generate = () => {
    const batch = filterPendingWords(candidates, batchSize);
    const inputs = batch.map(word => ({
      id: word.id,
      lemma: word.lemma,
      pos: word.pos,
      cefr: word.cefr,
      cambridgeUrl: cambridgeUrl(word.lemma),
    }));
    setPrompt(buildCambridgePrompt(inputs));
    setReport(null);
  };

  const copyPrompt = async () => {
    if (!prompt) return;
    try {
      await navigator.clipboard?.writeText(prompt);
      setReport({ ok: true, message: 'Đã sao chép prompt vào clipboard.' });
    } catch {
      setReport({ ok: false, message: 'Không thể truy cập clipboard; hãy tự bôi đen và copy.' });
    }
  };

  const downloadPrompt = () => {
    if (!prompt) return;
    const blob = new Blob([prompt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'cambridge-prompt.txt';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const runImport = async () => {
    setBusy(true);
    setReport(null);
    try {
      const records = parseCambridgeImport(json);
      const existing = new Map(allWords.map(word => [word.id, word]));
      const result = importCambridgeRecords(records, existing);
      if (result.updated.length) await saveCambridgeEnrichment(result.updated);
      setReport({
        ok: true,
        imported: result.imported,
        notFound: result.notFound,
        skippedInvalid: result.skippedInvalid,
      });
      if (result.updated.length) await onRefresh();
      setJson('');
      setPrompt('');
    } catch (reason) {
      setReport({ ok: false, message: reason instanceof Error ? reason.message : 'Có lỗi xảy ra.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="enrichment-panel card">
      <header className="enrichment-head">
        <div>
          <span className="eyebrow">BỔ SUNG NỘI DUNG</span>
          <h2>Bổ sung nghĩa Cambridge</h2>
        </div>
      </header>
      <p>
        Quét danh sách từ trong bộ lọc hiện tại: <b>{pendingCount.toLocaleString('vi-VN')}</b> từ còn
        thiếu nghĩa Việt hoặc ví dụ. Tạo prompt, chạy ở chatbot ngoài (ChatGPT/Claude), rồi dán JSON
        kết quả về để app ghi đè nghĩa + ví dụ.
      </p>
      <div className="enrichment-row">
        <label className="ai-field">
          <span>Số từ mỗi batch</span>
          <input
            type="number"
            min={1}
            max={MAX_BATCH_SIZE}
            value={batchSize}
            onChange={(event) =>
              setBatchSize(Math.min(MAX_BATCH_SIZE, Math.max(1, Math.floor(Number(event.target.value) || DEFAULT_BATCH_SIZE))))
            }
          />
        </label>
        <div className="ai-actions">
          <button className="solid-button" onClick={generate} disabled={!pendingCount}>
            Tạo prompt
          </button>
        </div>
      </div>
      {prompt && (
        <>
          <label className="ai-field">
            <span>Prompt</span>
            <textarea
              className="enrichment-textarea"
              aria-label="Prompt"
              readOnly
              value={prompt}
              rows={12}
              spellCheck={false}
            />
          </label>
          <div className="ai-actions">
            <button className="outline-button" onClick={() => void copyPrompt()}>Copy prompt</button>
            <button className="outline-button" onClick={downloadPrompt}>Tải .txt</button>
          </div>
        </>
      )}
      <label className="ai-field">
        <span>JSON kết quả</span>
        <textarea
          className="enrichment-textarea"
          aria-label="JSON kết quả"
          value={json}
          onChange={(event) => setJson(event.target.value)}
          rows={8}
          spellCheck={false}
        />
      </label>
      <div className="ai-actions">
        <button className="solid-button" onClick={() => void runImport()} disabled={busy || !json.trim()}>
          {busy ? 'Đang import…' : 'Import'}
        </button>
      </div>
      {report && (
        <div className={`enrichment-report ${report.ok ? 'is-ok' : 'is-error'}`}>
          {report.ok && report.imported !== undefined && (
            <p>
              Đã import <b>{report.imported}</b> từ · {report.notFound ?? 0} từ không tra được
              {report.skippedInvalid?.length ? ` · ${report.skippedInvalid.length} từ bị bỏ qua` : ''}.
            </p>
          )}
          {report.ok && report.skippedInvalid && report.skippedInvalid.length > 0 && (
            <ul>
              {report.skippedInvalid.slice(0, 5).map(item => (
                <li key={item.id}>{item.id}: {item.reason}</li>
              ))}
            </ul>
          )}
          {!report.ok && <p>{report.message}</p>}
        </div>
      )}
    </section>
  );
}
```

- [ ] **Step 4: Wiring `App.tsx`**

Trong `App`, sau khai báo `openNewSession` (khoảng dòng 166) thêm:

```ts
const refreshWords = async () => {
  setWords(await db.words.orderBy("lemma").toArray());
};
```

Sửa call site `<Catalogue ...>` trong `App` (dòng ~284) để thêm prop `onRefreshWords`:

```tsx
        {screen === "catalogue" && (
          <Catalogue
            words={words}
            query={query}
            setQuery={setQuery}
            level={level}
            setLevel={setLevel}
            select={openWord}
            reviews={reviews}
            reviewNow={openReviewSession}
            learnNew={openNewSession}
            deckMemberships={deckMemberships}
            onRefreshWords={refreshWords}
          />
        )}
```

Sửa signature `function Catalogue({ ... }: { ... })` (dòng ~631) để nhận và khởi tạo `onRefreshWords`:

```ts
  onRefreshWords: () => Promise<void>,
```

và trong list props phân tách thêm `onRefreshWords,`.

Trong `Catalogue`, sau khối `const deckWords = useMemo(...)` thêm:

```ts
  const levelCandidates = useMemo(
    () => deckWords.filter((word) => level === "All" || word.cefr === level),
    [deckWords, level],
  );
```

Thêm import `CambridgeEnrichmentPanel` vào đầu `App.tsx`:

```ts
import { CambridgeEnrichmentPanel } from './features/enrichments/CambridgeEnrichmentPanel';
```

Chèn panel vào giữa JSX của `Catalogue` — ngay sau `</section>` đóng khối `.catalogue-tools` (trước `<section className="catalogue-list card">`):

```tsx
      <CambridgeEnrichmentPanel
        candidates={levelCandidates}
        allWords={words}
        onRefresh={onRefreshWords}
      />
```

- [ ] **Step 5: Thêm CSS vào `src/styles.css`**

Append ở cuối file (hoặc sau khối `.ai-actions .outline-button` ~ dòng 3181):

```css
.enrichment-panel {
  display: grid;
  gap: 14px;
  margin-top: 18px;
}
.enrichment-head h2 {
  margin: 8px 0 0;
  font:
    600 26px/1.2 Literata,
    Georgia,
    serif;
}
.enrichment-panel > p {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.6;
}
.enrichment-row {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  align-items: end;
  gap: 14px;
}
.enrichment-textarea {
  width: 100%;
  padding: 10px 11px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  font: 500 12px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace;
  resize: vertical;
  min-height: 120px;
}
.enrichment-textarea:focus {
  border-color: var(--brand);
  outline: none;
}
.enrichment-report {
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  font-size: 13px;
}
.enrichment-report.is-ok {
  border-color: var(--brand-border);
  background: var(--brand-tint);
}
.enrichment-report.is-error {
  border-color: #d64545;
  background: #fdeeee;
}
.enrichment-report ul {
  margin: 6px 0 0;
  padding-left: 18px;
  color: var(--muted);
  font-size: 12px;
}
```

- [ ] **Step 6: Chạy test panel + typecheck**

Run: `npx vitest run tests/unit/cambridgeEnrichmentPanel.test.tsx`
Expected: PASS (2 tests).

Run: `npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/features/enrichments/CambridgeEnrichmentPanel.tsx src/features/enrichments/cambridgeRepository.ts tests/unit/cambridgeEnrichmentPanel.test.tsx src/App.tsx src/styles.css src/repositories/db.ts src/domain/cambridgeEnrichment.ts
git commit -m "feat: add cambridge enrichment panel to catalogue"
```

---

### Task 6: Verify toàn bộ

**Files:**
- Không tạo/sửa file mới (chỉ verify).

- [ ] **Step 1: Chạy toàn bộ unit tests**

Run: `npm test`
Expected: PASS — toàn bộ suite hiện có + các test mới đều xanh.

- [ ] **Step 2: Build + typecheck**

Run: `npm run build`
Expected: build thành công (tsc + vite build không lỗi).

- [ ] **Step 3: Manual smoke test**

Run: `npm run dev` rồi mở app:
1. Vào Kho từ → panel "Bổ sung nghĩa Cambridge" hiển thị số từ thiếu theo deck + level đang chọn.
2. Bấm "Tạo prompt" → prompt hiển thị có danh sách từ, url Cambridge, đúng batch size.
3. Copy prompt / Tải .txt hoạt động.
4. Dán JSON không hợp lệ → bấm Import → báo lỗi "JSON không hợp lệ", không ghi gì.
5. Dán JSON hợp lệ (1–2 từ) → Import → báo "Đã import N từ"; mở thẻ từ đó thấy nghĩa + ví dụ mới.

- [ ] **Step 4: Commit nếu có sửa phát sinh**

Chỉ commit nếu smoke test phát hiện lỗi cần sửa; nếu không, bỏ qua bước này.

```bash
git status
# (chỉ commit khi có thay đổi thực sự)
```

---

## Self-review notes

- Spec coverage: filter (§4 → Task 1), prompt (§5 → Task 2), parse/validate/flatten/overwrite semantics (§3.2, §6 → Task 3), data model `senses` (§9 → Task 4), UI panel + App/Catalogue wiring + styles (§7, §11 → Task 5), error handling & báo cáo (§8 → Task 3 + Task 5), testing (§10 → Task 1–3 + component test Task 5). Cả 12 mục spec đều có task tương ứng.
- Type consistency: `CambridgeSense`, `WordLike`, `CambridgeImportRecord`, `CambridgeEnrichedWord`, `CambridgeImportResult`, `buildCambridgePrompt`, `filterPendingWords`, `parseCambridgeImport`, `importCambridgeRecords`, `flattenSenses` — tên và signature giống nhau xuyên suốt các task. `Word` (db.ts) assignable vào `WordLike`; `CambridgeEnrichedWord<Word>[]` assignable vào `Word[]` để `saveCambridgeEnrichment`.
- Không task nào chứa placeholder.