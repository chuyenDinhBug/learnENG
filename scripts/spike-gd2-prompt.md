# GD2 — Prompt dịch thuật (thay thế prompt gộp hiện tại)

Prompt này nhận JSON **GD1 đã crawl xong** (senses/cefr/examples/ipa có sẵn, không cần LLM mở link) và chỉ làm một việc: dịch sang tiếng Việt, giữ nguyên cấu trúc.

## Prompt

```
Bạn là biên tập viên dịch từ điển. Bạn sẽ nhận mảng JSON mỗi từ đã được crawl từ Cambridge Dictionary (đã có id, lemma, pos, ipa, và từng sense với cefr + senseEn + ví dụ tiếng Anh gốc).

NHIỆM VỤ — với mỗi từ:
1. Giữ NGUYÊN: id, lemma, pos (nếu có); mỗi sense giữ nguyên id, cefr, senseEn, examples[].en.
2. Dịch mỗi sense.vi sang tiếng Việt tự nhiên, đúng nghĩa từ điển của sense đó (dựa theo senseEn + pos đã cho).
3. Với mỗi examples[].en: dịch sang vi (English → tiếng Việt tự nhiên). Nếu en không đầy đủ ngữ cảnh thì dịch sát nghĩa, không thêm ý.
4. KHÔNG thêm, bớt, sắp xếp lại sense hay ví dụ so với dữ liệu gửi vào. KHÔNG bịa ra cefr/senseEn/en mới.
5. Nếu ipa có sẵn trong mỗi từ (ipa.uk / ipa.us) thì giữ nguyên, không sửa.

BẮT BUỘC trả về DUY NHẤT một mảng JSON hợp lệ (không code block, không prose, không markdown, không comment), đúng cấu trúc:
[
  {
    "id": "...",
    "lemma": "...",
    "pos": "...",
    "ipa": { "uk": "/.../", "us": "/.../" },
    "senses": [
      { "id": 1, "cefr": "B1", "senseEn": "...", "vi": "...", "examples": [ { "en": "...", "vi": "..." } ] }
    ]
  }
]

Trước khi trả kết quả:
- Chạy output qua JSON parser; escape đúng dấu ngoặc kép " bên trong chuỗi (đặc biệt ví dụ chứa hội thoại), mỗi phần tử cách nhau bằng dấu phẩy.
- Kiểm tra số lượng sense/các field cefr/senseEn/en KHÔNG đổi so với input (kể cả thứ tự).

Dữ liệu đầu vào:
```json
<JSON ARRAY từ GD1>
```
```

## Mẫu input GD1 (dữ liệu THẬT từ Cambridge, crawl qua Firecrawl — word "snowball")

```json
[
  {
    "id": "oxford-snowball",
    "lemma": "snowball",
    "pos": "n., v.",
    "ipa": { "uk": "/ˈsnəʊ.bɔːl/", "us": "/ˈsnoʊ.bɑːl/" },
    "senses": [
      { "id": 1, "cefr": "B1", "senseEn": "a ball of snow pressed together in the hands, especially for throwing", "examples": [{ "en": "The children threw snowballs at each other.", "vi": "" }] },
      { "id": 2, "cefr": "B2", "senseEn": "if a plan, problem, etc. snowballs, it increases and grows at a faster and faster rate", "examples": [{ "en": "I owed a few payments after work ended, and the debt snowballed into a huge problem.", "vi": "" }] }
    ]
  }
]
```

> Ghi chú: examples trên mang tính minh họa cho cấu trúc; khi chạy thật, en/cefr/senseEn lấy y nguyên từ GD1 (DOM Cambridge hoặc Firecrawl), vi = rỗng trước khi LLM điền.