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