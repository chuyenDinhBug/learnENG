const LEVEL_RANK = { B2: 0, B1: 1, A2: 2, A1: 3 };

export function sortByLevelThenLemma(records) {
  return records
    .filter((record) => record.cambridge && typeof record.lemma === 'string')
    .sort((a, b) => (LEVEL_RANK[a.cefr] ?? 4) - (LEVEL_RANK[b.cefr] ?? 4) || a.lemma.localeCompare(b.lemma));
}

export function buildGd2Prompt(records, { minLevel = null } = {}) {
  const minRank = minLevel ? LEVEL_RANK[minLevel] : Infinity;
  const wordList = sortByLevelThenLemma(records)
    .filter((record) => LEVEL_RANK[record.cefr] <= minRank)
    .map(({ id, lemma, cefr, pos, cambridge }) => ({
      id, lemma, cefr, pos,
      entries: (cambridge.entries ?? []).map((sense) => ({
        id: sense.id, cefr: sense.cefr ?? cefr, senseEn: sense.def, examples: sense.examples ?? [],
      })),
    }));
  return [
    'Bạn là biên tập viên dịch từ điển Anh–Việt. Dịch các nghĩa và ví dụ đã crawl từ Cambridge sang tiếng Việt tự nhiên.',
    'Luật:',
    '1. Với MỖI từ trong danh sách, giữ nguyên id/lemma. Với MỖI sense giữ nguyên id, cefr, senseEn (tiếng Anh đã có, không sửa), chỉ điền vi (bản dịch tự nhiên).',
    '2. Với MỖI example giữ nguyên en (đã có), điền vi. Nếu examples rỗng thì để mảng rỗng.',
    '3. Không bịa nghĩa; dịch sát nghĩa senseEn. Không thêm/sót từ.',
    '4. Chỉ trả về DUY NHẤT JSON array hợp lệ (không code block, không prose, không markdown).',
    '5. Escape chuỗi có dấu ngoặc kép trong nội dung câu ví dụ/vi (dùng \\"). Giữa các phần tử có đủ dấu phẩy; không dấu phẩy thừa trước } hoção ].',
    '',
    'Danh sách từ (đã sắp theo level cao→thấp):',
    '```json',
    JSON.stringify(wordList, null, 2),
    '```',
    '',
    'Output JSON: [ { "id": "...", "lemma": "...", "senses": [ { "id": 1, "cefr": "B2", "senseEn": "...", "vi": "...", "examples": [ { "en": "...", "vi": "..." } ] } ] } ]',
  ].join('\n');
}