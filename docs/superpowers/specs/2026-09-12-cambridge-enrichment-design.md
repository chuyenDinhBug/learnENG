# Design: Bổ sung nghĩa Việt + ví dụ từ Cambridge theo batch

**Ngày**: 2026-09-12
**Trạng thái**: Draft
**Phạm vi**: Trang Kho từ (`catalogue`) — feature bổ sung nghĩa tiếng Việt và ví dụ (theo từ điển Cambridge) cho các từ chưa đủ dữ liệu, dưới dạng prompt sinh ngoài rồi import JSON ngược về app.

## 1. Bối cảnh

App là web học từ vựng (Vite + React + Dexie). Kho từ Oxford 3000 được seed vào `db.words`; phần lớn từ bắt đầu với `vi = 'Chưa có nghĩa tiếng Việt'` và chưa có ví dụ. Luồng enrich hiện tại là script ngoài (`enrich-learning-content.mjs`, `crawl-cambridge-batch.mjs`, `merge-ai-learning-batch.mjs`) ghi vào file JSON trong `public/data` rồi `ensureSeed` merge vào Dexie.

Feature này đưa luồng enrich vào trong UI: người dùng tự lọc từ thiếu dữ liệu, tự tạo prompt, dán prompt ra chatbot ngoài (ChatGPT/Claude), rồi dán JSON kết quả vào app để import ghi đè dữ liệu. **Không gọi API AI trong app** — về cơ bản là một luồng copy/paste có kiểm soát.

## 2. Luồng người dùng

1. Mở trang Kho từ, chọn deck (Oxford 3000 / Từ từ bài nghe) và level (All / A1 / A2 / B1 / B2).
2. Mở panel **"Bổ sung nghĩa Cambridge"**; panel quét và hiển thị số từ chưa đủ dữ liệu trong deck + level đang chọn.
3. Nhập batch size (mặc định 100, tối đa 300), bấm **"Tạo prompt"**.
4. App sinh prompt text chứa danh sách từ (JSON) + hướng dẫn. Người dùng **Copy** và dán vào chatbot ngoài.
5. Chatbot trả JSON array. Người dùng **dán JSON vào textarea** và bấm **"Import"**.
6. App parse → validate → ghi đè dữ liệu → báo cáo kết quả; danh sách từ trong kho được refresh ngay.

## 3. Contract dữ liệu

### 3.1 Records gửi vào prompt (mỗi từ trong batch)

```json
{
  "id": "oxford-3000.0067",
  "lemma": "abandon",
  "pos": "verb",
  "cefr": "B2",
  "cambridgeUrl": "https://dictionary.cambridge.org/dictionary/english/abandon"
}
```

- `cefr` là level Oxford 3000 của từ (chỉ tham khảo).
- `id` phải là id ổn định của Oxford (dùng để map về `db.words` khi import).

### 3.2 Schema đầu ra từ chatbot (bắt buộc là một JSON array)

```json
[
  {
    "id": "oxford-3000.0067",
    "lemma": "abandon",
    "senses": [
      {
        "id": 1,
        "cefr": "B2",
        "senseEn": "to leave a place or thing forever",
        "vi": "từ bỏ, bỏ rơi",
        "examples": [
          { "en": "They had to abandon the game because of the storm.", "vi": "Họ phải bỏ dở trận đấu vì bão." }
        ]
      },
      {
        "id": 2,
        "cefr": "B1",
        "senseEn": "to stop doing something before it is finished",
        "vi": "bỏ dở, từ bỏ giữa chừng",
        "examples": []
      }
    ]
  }
]
```

Quy tắc:
- Mỗi record tương ứng một từ, giữ nguyên `id` và `lemma`.
- `senses[]`: liệt kê **tất cả** các nghĩa phù hợp với `pos` đã cho, theo thứ tự trang Cambridge. Mỗi sense có `id` (số thứ tự 1-based), `cefr` (thẻ trình độ A1–C2 hiển thị trên trang Cambridge), `senseEn` (nghĩa viết lại theo Cambridge), `vi` (bản dịch tiếng Việt), `examples` (tối đa 2 ví dụ ngắn đúng nghĩa đó + bản dịch Việt; được phép rỗng nếu trang không có đủ).
- Từ không tra được trên Cambridge → `{ "id": "...", "lemma": "...", "status": "not-found" }`.

## 4. Tiêu chí lọc từ chưa đủ dữ liệu

Trong **deck + level đang chọn**, một từ được đưa vào batch khi **thiếu nghĩa HOẶC thiếu ví dụ**:

- **Thiếu nghĩa**: `!vi || vi === 'Chưa có nghĩa tiếng Việt'`.
- **Thiếu ví dụ**: không tồn tại phần tử nào trong `examples[]` có đủ cặp `{en, vi}` non-empty, đồng thời không tồn tại cặp `example` + `exampleVi` non-empty.

Batch lấy `batchSize` từ đầu tiên đạt tiêu chí (theo thứ tự lemma). Từ đã đủ cả nghĩa và ví dụ thì không bao giờ vào batch.

## 5. Prompt template (sinh bởi app)

Prompt được viết bằng tiếng Việt, gồm:

1. Vai trò: biên tập viên dịch từ điển, làm việc theo `dictionary.cambridge.org`.
2. Danh sách từ: chính là mảng JSON ở **3.1** (với `cambridgeUrl` cho từng từ).
3. Hướng dẫn:
   - Liệt kê tất cả nghĩa phù hợp POS, theo thứ tự trang Cambridge.
   - KHÔNG bịa nghĩa/ví dụ; ví dụ phải lấy từ trang Cambridge, tối đa 2 ví dụ/nghĩa.
   - Mỗi nghĩa ghi rõ thẻ CEFR (A1–C2) hiển thị trên trang.
   - Dịch sang tiếng Việt tự nhiên (không dịch word-for-word).
4. Yêu cầu đầu ra:
   - Chỉ trả về DUY NHẤT một JSON array hợp lệ, không markdown, không prose, không comment.
   - Giữ nguyên `id`/`lemma`; không thêm/sót từ so với danh sách gửi vào.
   - Từ không tra được → record `status: "not-found"`.
5. Nhắc kiểm định: "Sau 5–8 từ đầu, nếu format chưa đúng hãy dừng và sửa cả phản hồi."

## 6. Import & merge semantics

Panel xử lý JSON dán vào theo luồng:

1. **Parse**: `JSON.parse`; nếu thất bại → báo lỗi rõ, không ghi gì.
2. **Validate từng record**:
   - Record hợp lệ: có `id` tồn tại trong `db.words`, có `senses[]` non-empty, mỗi sense có `vi` non-empty string; `examples` là mảng (có thể rỗng) các phần tử `{en, vi}` đều non-empty string.
   - Record `status === 'not-found'` → không lỗi, đếm riêng (ưu tiên hơn `senses` — nếu record có cả `status` và `senses` thì coi là not-found).
   - Record không hợp lệ (id không tồn tại, thiếu `senses`/`vi`, sai kiểu, `examples` sai) → bỏ qua, ghi lại lý do ngắn cho từng record.
   - JSON có id trùng lặp → dùng record cuối.
3. **Ghi đè** (chỉ với record hợp lệ), update `db.words`:
   - `vi` = nối các sense `vi` → 1 nghĩa: `"vi"`; **n > 1 nghĩa**: `"1. vi1; 2. vi2; 3. vi3"`.
   - `senses` = lưu nguyên cấu trúc (kèm `cefr`).
   - `examples` = gộp ví dụ mọi sense theo đúng thứ tự sense (giữ `{en, vi}`).
   - `example` / `exampleVi` = cặp ví dụ đầu tiên (nếu có).
   - **KHÔNG** đổi `word.cefr` (giữ level Oxford 3000); **KHÔNG** đụng `reviews`, `reviewLogs`, `decks`, `deckMemberships`, tiến độ FSRS.
4. **Báo cáo**: `{ imported, notFound, skippedInvalid[] }`.
5. **Refresh UI**: cập nhật state `words` trong `App` để catalogue phản chiếu ngay.

## 7. Cấu trúc UI (panel)

Panel **"Bổ sung nghĩa Cambridge"** nằm trên trang Kho từ. `Catalogue` đã sở hữu `deckId`/`level` và tính `deckWords`; panel chỉ nhận **danh sách từ ứng viên** (`candidates` = `deckWords` đã lọc theo `level`) và callback `onImported` để refresh:

- Phần thông tin: số từ chưa đủ dữ liệu trong bộ lọc hiện tại (+ nút "Quét lại").
- Input `batch size` (mặc định 100, min 1, max 300) + nút **"Tạo prompt"**.
- Textarea prompt (readonly) + nút **"Copy"** + nút tải file `.txt`.
- Textarea **"Dán JSON kết quả"** + nút **"Import"**.
- Vùng báo cáo kết quả import (imported / not-found / invalid với lý do ngắn).

## 8. Xử lý lỗi

| Tình huống | Hành vi |
|---|---|
| JSON không parse được | Báo lỗi "JSON không hợp lệ", không ghi gì |
| `id` không tồn tại trong DB | Bỏ qua, liệt kê `"id: id không tồn tại"` |
| Sense thiếu `vi` / `examples` sai kiểu | Bỏ qua record (ghi lý do) |
| `status: not-found` | Bỏ qua, đếm riêng |
| Trùng `id` trong JSON | Dùng record cuối |
| Import thành công | Báo `imported` + refresh catalogue |

## 9. Thay đổi data model

Thêm field tuỳ chọn `senses` vào type `Word` trong `src/repositories/db.ts`:

```ts
type Sense = { id: number; cefr: string; senseEn: string; vi: string; examples: Array<{ en: string; vi: string }> };
// Word thêm: senses?: Sense[];
```

`senses` chỉ là field phụ — mọi màn hình hiện có vẫn dùng `vi` / `examples` / `example` / `exampleVi` như cũ. Không đổi version index của Dexie (field không indexed).

## 10. Testing

Unit test (vitest) cho domain module `src/domain/cambridgeEnrichment.ts`:

- **Filter**: từ thiếu nghĩa / thiếu ví dụ / đủ cả hai (không vào batch) / đa nghĩa đầy đủ / tôn trọng deck+level.
- **Prompt**: chứa `id`, `lemma`, `cambridgeUrl`, đủ hướng dẫn, đúng số lượng từ theo batch size.
- **Parser**: JSON hợp lệ; `not-found`; JSON hỏng; id không tồn tại; sense thiếu `vi`; `examples` rỗng (vẫn chấp nhận); sai kiểu; trùng id dùng record cuối; flatten `vi` (1 vs nhiều nghĩa).

Component test cho panel (tuỳ chọn, nếu có thời gian): tạo prompt → copy hiển thị đúng; dán JSON → import gọi đúng callback.

## 11. Files

- `src/domain/cambridgeEnrichment.ts` (mới): filter + buildPrompt + parseImport + flatten.
- `src/features/enrichments/CambridgeEnrichmentPanel.tsx` (mới).
- `src/repositories/db.ts`: thêm type `Sense`, field `senses` vào `Word`.
- `src/App.tsx`: thêm `refreshWords` (re-query `db.words` → `setWords`) và truyền xuống `Catalogue` → panel.
- `src/styles.css`: style panel.
- `src/test/cambridgeEnrichment.test.ts` (mới): unit tests.

## 12. Không nằm trong scope (non-goals)

- Không gọi API AI trực tiếp trong app (luồng copy/paste).
- Không tách từ đa nghĩa thành nhiều thẻ riêng (giữ model 1 thẻ/từ).
- Không đổi `word.cefr` theo sense level.
- Không crawl Cambridge tự động trong app.
- Không thêm index Dexie / không thay đổi schema phiên bản.