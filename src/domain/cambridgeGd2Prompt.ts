const LEVEL_RANK: Record<string, number> = { B2: 0, B1: 1, A2: 2, A1: 3 };

export type Gd2Ipa = { uk?: string; us?: string };

export type Gd2Sense = {
  id: number;
  pos?: string;
  cefr?: string | null;
  def: string;
  examples?: string[];
  ipa?: Gd2Ipa | null;
};

export type Gd2CambridgeRecord = {
  id: string;
  lemma?: string;
  cefr?: string;
  cambridge?: {
    ipa?: Gd2Ipa | null;
    entries?: Gd2Sense[];
  };
};

type BuildGd2PromptOptions = {
  minLevel?: string | null;
  limit?: number;
};

function hasLemma(record: Gd2CambridgeRecord): record is Gd2CambridgeRecord & { lemma: string } {
  return typeof record.lemma === 'string';
}

export function sortByLevelThenLemma<T extends { cefr?: string; lemma?: string }>(records: T[]): T[] {
  return records
    .filter((record): record is T & { lemma: string } => typeof record.lemma === 'string')
    .sort((a, b) => (LEVEL_RANK[a.cefr ?? ''] ?? 4) - (LEVEL_RANK[b.cefr ?? ''] ?? 4) || a.lemma.localeCompare(b.lemma));
}

export function buildGd2Prompt(records: Gd2CambridgeRecord[], options: BuildGd2PromptOptions = {}): string {
  const { minLevel = null, limit } = options;
  const minRank = minLevel && LEVEL_RANK[minLevel] !== undefined ? LEVEL_RANK[minLevel] : Infinity;
  const wordList = records
    .filter(hasLemma)
    .filter((record) => Boolean(record.cambridge?.entries?.length))
    .sort((a, b) => (LEVEL_RANK[a.cefr ?? ''] ?? 4) - (LEVEL_RANK[b.cefr ?? ''] ?? 4) || a.lemma.localeCompare(b.lemma))
    .filter((record) => (LEVEL_RANK[record.cefr ?? ''] ?? 4) <= minRank)
    .slice(0, limit)
    .map(({ id, lemma, cefr, cambridge }) => {
      const entries = cambridge?.entries ?? [];
      const pos = entries.find((sense) => sense.pos)?.pos ?? '';
      const ipa = cambridge?.ipa ?? null;
      return {
        id, lemma, cefr,
        ...(pos ? { pos } : {}),
        ...(ipa ? { ipa } : {}),
        entries: entries.map((sense) => ({
          id: sense.id,
          cefr: sense.cefr ?? cefr,
          pos: sense.pos ?? '',
          senseEn: sense.def,
          ipa: sense.ipa ?? null,
          examples: sense.examples ?? [],
        })),
      };
    });
  return [
    'Bạn là biên tập viên dịch từ điển Anh–Việt. Dịch các nghĩa và ví dụ đã crawl từ Cambridge sang tiếng Việt tự nhiên.',
    'Luật:',
    '1. Với MỖI từ trong danh sách, giữ nguyên id/lemma. pos và ipa (nếu có) chỉ là thông tin tham khảo, không sửa. Với MỖI sense giữ nguyên id, cefr, senseEn (tiếng Anh đã có, không sửa), chỉ điền vi (bản dịch tự nhiên).',
    '2. Với MỖI example giữ nguyên en (đã có), điền vi. Nếu examples rỗng thì để mảng rỗng.',
    '3. Không bịa nghĩa; dịch sát nghĩa senseEn. Không thêm/sót từ.',
    '4. Xuất kết quả ra file .json chứa mảng JSON hợp lệ (tạo/trả file, không in JSON lên màn hình chat). Nếu môi trường không tạo được file thì in JSON thuần, không code block, không prose, không markdown.',
    '5. Escape chuỗi có dấu ngoặc kép trong nội dung câu ví dụ/vi (dùng \\"). Giữa các phần tử có đủ dấu phẩy; không dấu phẩy thừa trước } hoặc ].',
    '',
    'Danh sách từ (đã sắp theo level cao→thấp):',
    '```json',
    JSON.stringify(wordList, null, 2),
    '```',
    '',
    'Nội dung file .json: [ { "id": "...", "lemma": "...", "pos": "...", "ipa": { "uk": "/.../", "us": "/.../" }, "senses": [ { "id": 1, "cefr": "B2", "senseEn": "...", "vi": "...", "examples": [ { "en": "...", "vi": "..." } ] } ] } ]',
  ].join('\n');
}