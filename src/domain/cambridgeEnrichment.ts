import { jsonrepair } from 'jsonrepair';

export const MISSING_VI_PLACEHOLDER = 'Chưa có nghĩa tiếng Việt';
export const DEFAULT_BATCH_SIZE = 20;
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

export function senseLines(senses: CambridgeSense[] | undefined, fallbackVi: string): string[] {
  if (senses && senses.length > 1) return senses.map((sense, index) => `${index + 1}. ${sense.vi}`);
  return [fallbackVi];
}

export type CambridgeWordInput = { id: string; lemma: string; pos: string; cefr: string; cambridgeUrl: string };

export function buildCambridgePrompt(words: CambridgeWordInput[]): string {
  const wordList = JSON.stringify(words, null, 2);
  return [
    'Bạn là biên tập viên dịch từ điển. Làm việc hoàn toàn theo dictionary.cambridge.org — mỗi từ có link Cambridge cho sẵn. Với mỗi từ:',
    '1. Mở link Cambridge, liệt kê TẤT CẢ các nghĩa (sense) phù hợp với POS đã cho, theo đúng thứ tự trang Cambridge.',
    '2. Mỗi nghĩa ghi: id (số 1, 2, 3...), cefr (thẻ trình độ A1–C2 hiển thị trên trang), senseEn (nghĩa viết lại ngắn theo Cambridge), vi (bản dịch tiếng Việt tự nhiên).',
    '3. Với MỖI nghĩa, lấy tối đa 1 ví dụ ngắn có trên trang Cambridge thuộc đúng nghĩa đó và dịch sang tiếng Việt (fields en / vi). Nếu trang không có ví dụ cho nghĩa đó thì để mảng rỗng.',
    '4. KHÔNG bịa nghĩa hoặc ví dụ. Nếu từ không có trong Cambridge, trả record: { "id": "...", "lemma": "...", "status": "not-found" }.',
    '5. Bắt buộc trả về DUY NHẤT một file .json chứa JSON array hợp lệ (không code block, không prose, không markdown, không comment), giữ nguyên id/lemma, không thêm/sót từ so với danh sách gửi vào.',
    '6. Kiểm định: sau 5–8 từ đầu, nếu format chưa đúng hãy dừng và tự sửa cả phản hồi trước khi tiếp tục.',
    '7. TRƯỚC KHI TRẢ KẾT QUẢ, bắt buộc chạy toàn bộ output qua bộ phân tích JSON (JSON parser); đặc biệt escape đúng mọi dấu ngoặc kép " nằm bên trong chuỗi. Giữa các phần tử liền nhau bắt buộc có dấu phẩy (`,`), không để dấu phẩy thừa trước ngoặc đóng (} hoặc ]). Nếu parser báo lỗi, tự sửa rồi mới trả.',
    '8. Chuỗi chứa dấu ngoặc kép thô (vd hội thoại) là NGUYÊN NHÂN GÂY LỖI JSON phổ biến — bắt buộc escape. ĐÚNG: "en": "I will pay you back tomorrow. \\"OK, no problem.\\"". SAI: "en": ""I will pay you back tomorrow." "OK, no problem."".',
    '',
    'Danh sách từ (mỗi từ mang pos + level Oxford + link Cambridge):',
    '```json',
    wordList,
    '```',
    '',
    'Nội dung file .json trả về bắt buộc là mảng JSON theo đúng cấu trúc: [ { "id": "...", "lemma": "...", "senses": [ { "id": 1, "cefr": "B2", "senseEn": "...", "vi": "...", "examples": [ { "en": "...", "vi": "..." } ] } ] } ]',
  ].join('\n');
}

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

function isValidJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function fallbackJsonRepair(raw: string): string {
  const out: string[] = [];
  let inString = false;
  let lastNonWs = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (ch === '\\') {
        out.push(ch);
        if (i + 1 < raw.length) out.push(raw[++i]);
        continue;
      }
      if (ch === '"') {
        const next = raw.slice(i + 1).trimStart()[0];
        if (next === undefined || ':],}\n\r'.includes(next)) {
          inString = false;
          out.push(ch);
          lastNonWs = '"';
        } else {
          out.push('\\"');
        }
        continue;
      }
      out.push(ch);
    } else {
      if (ch === '"') {
        inString = true;
        out.push(ch);
        continue;
      }
      if ((ch === '{' || ch === '[') && (lastNonWs === '}' || lastNonWs === ']')) {
        out.push(',');
      }
      if (ch === ',') {
        const next = raw.slice(i + 1).trimStart()[0];
        if (lastNonWs === ',' || next === '}' || next === ']') continue;
      }
      out.push(ch);
      if (!/\s/.test(ch)) lastNonWs = ch;
    }
  }
  return out.join('');
}

export function repairCambridgeJson(raw: string): string | null {
  if (!raw.trim()) return null;
  if (isValidJson(raw)) return raw;
  let repaired = '';
  try {
    repaired = jsonrepair(raw);
  } catch {
    repaired = fallbackJsonRepair(raw);
  }
  if (!isValidJson(repaired)) return null;
  const parsed: unknown = JSON.parse(repaired);
  const looksLikeRecordArray = Array.isArray(parsed) && parsed.every(element => Boolean(element) && typeof element === 'object');
  return looksLikeRecordArray ? repaired : null;
}

export function parseCambridgeImport(json: string): CambridgeImportRecord[] {
  const repaired = repairCambridgeJson(json);
  if (repaired === null) throw new Error('JSON không hợp lệ');
  const parsed: unknown = JSON.parse(repaired);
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