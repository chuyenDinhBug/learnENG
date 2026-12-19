import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const LEVEL_RANK = { B2: 0, B1: 1, A2: 2, A1: 3 };
const BATCH_SIZE = 100;

const level = process.argv[2] ?? 'B2';
if (!(level in LEVEL_RANK)) { console.error(`level không hợp lệ: ${level} (chấp nhận ${Object.keys(LEVEL_RANK).join(', ')})`); process.exit(1); }

const data = JSON.parse(await (await import('node:fs/promises')).readFile(join(root, 'public/data/learning-content.json'), 'utf8'));

const records = data
  .filter((record) => typeof record.lemma === 'string' && Array.isArray(record.cambridge?.entries) && record.cambridge.entries.length > 0)
  .filter((record) => record.cefr === level)
  .sort((a, b) => (LEVEL_RANK[a.cefr ?? ''] ?? 4) - (LEVEL_RANK[b.cefr ?? ''] ?? 4) || a.lemma.localeCompare(b.lemma));

const batches = [];
for (let i = 0; i < records.length; i += BATCH_SIZE) batches.push(records.slice(i, i + BATCH_SIZE));

const outDir = join(root, 'cambridge-gd2-output', level.toLowerCase());
mkdirSync(outDir, { recursive: true });

const PROMPT_HEAD = [
  'Bạn là biên tập viên dịch từ điển Anh–Việt. Dịch các nghĩa và ví dụ đã crawl từ Cambridge sang tiếng Việt tự nhiên.',
  'Luật:',
  '1. Với MỖI từ trong danh sách, giữ nguyên id/lemma. pos và ipa (nếu có) chỉ là thông tin tham khảo, không sửa. Với MỖI sense giữ nguyên id, cefr, senseEn (tiếng Anh đã có, không sửa), chỉ điền vi (bản dịch tự nhiên).',
  '2. Với MỖI example giữ nguyên en (đã có), điền vi. Nếu examples rỗng thì để mảng rỗng.',
  '3. Không bịa nghĩa; dịch sát nghĩa senseEn. Không thêm/sót từ.',
  '4. Xuất kết quả ra file .json chứa mảng JSON hợp lệ (tạo/trả file, không in JSON lên màn hình chat). Nếu môi trường không tạo được file thì in JSON thuần, không code block, không prose, không markdown.',
  '5. Escape chuỗi có dấu ngoặc kép trong nội dung câu ví dụ/vi (dùng \\"). Giữa các phần tử có đủ dấu phẩy; không dấu phẩy thừa trước } hoặc ].',
  '',
].join('\n');

function shapeWord({ id, lemma, cefr, cambridge }) {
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
}

const OUTPUT_SCHEMA = 'Nội dung file .json: [ { "id": "...", "lemma": "...", "pos": "...", "ipa": { "uk": "/.../", "us": "/.../" }, "senses": [ { "id": 1, "cefr": "B2", "senseEn": "...", "vi": "...", "examples": [ { "en": "...", "vi": "..." } ] } ] } ]';

batches.forEach((batch, index) => {
  const number = String(index + 1).padStart(2, '0');
  const wordList = batch.map(shapeWord);
  const prompt = [
    PROMPT_HEAD,
    `Bộ dữ liệu trình độ: ${level}.`,
    'Danh sách từ (đã sắp theo level cao→thấp):',
    '```json',
    JSON.stringify(wordList, null, 2),
    '```',
    '',
    OUTPUT_SCHEMA,
  ].join('\n');
  const padded = String(batch.length).padStart(3, '0');
  writeFileSync(join(outDir, `batch-${number}-${padded}.prompt.txt`), prompt, 'utf8');
  writeFileSync(join(outDir, `batch-${number}-${padded}.wordlist.json`), JSON.stringify(wordList, null, 2), 'utf8');
  console.log(`batch-${number}: ${batch.length} từ (${batch[0].lemma} → ${batch[batch.length - 1].lemma})`);
});