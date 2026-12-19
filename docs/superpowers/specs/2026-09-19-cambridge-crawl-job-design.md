# Design: Cambridge Crawl Job (chạy từ UI)

**Ngày**: 2026-09-19
**Trạng thái**: Draft — chờ review
**Bối cảnh**: App VocabNDictation (PWA, Vite + React). Hiện crawl Cambridge dùng Firecrawl cloud qua CLI (`scripts/crawl-cambridge-batch.mjs`), chạy tay, không UI. Spike đã chứng minh bộ **Crawlee + Playwright + Camoufox** vượt Cloudflare 7/7 từ trên kết nối residential (chi tiết: câu trước). Feature này đưa việc crawl vào UI, chạy **local-only** (giống youtube-import), với rate limit, theo dõi tiến trình, pause/resume.

## 1. Mục đích

Người dùng (chủ app) kích hoạt crawl Cambridge cho các từ còn thiếu trong Oxford 3000 ngay trong app khi `npm run dev`. Job chạy nền trên máy local, ghi dữ liệu Cambridge (GD1: senses, IPA UK/US, ví dụ, CEFR, URL) vào `public/data/learning-content.json` sau mỗi từ. Progress theo dõi được, có thể tạm dừng / chạy tiếp / dừng hẳn, chống chết máy giữa chừng (resume sau khi restart dev-server).

**Phạm vi KHÔNG gồm**: dịch nghĩa Việt (GD2) — GD2 vẫn là thao tác thủ công ngoài (copy prompt → LLM → dán kết quả về), nhưng prompt tạo ra được sắp theo level cao→thấp để tiện xử lý từng đợt.

## 2. Kiến trúc

```
Browser (PWA, npm run dev)
  │  fetch /api/cambridge-crawl/status|start|pause|resume|stop|prompt
  ▼
Vite dev-server middleware  (scripts/cambridge-crawl-plugin.mjs)
  │  sinh job mới / đọc job-state
  ▼
CambridgeCrawlJob (scripts/cambridge-crawl-job.mjs, chạy trong tiến trình dev-server)
  │  Crawlee PlaywrightCrawler + Camoufox (concurrency + delay)
  ▼
public/data/learning-content.json   (ghi đè từng từ = checkpoint)
.cambridge-crawl/job-state.json     (queue + progress + tùy chọn = resume khi restart)
```

- Plugin đăng ký trong `vite.config.ts` cùng dòng với `youtubeImportPlugin()`.
- Job chạy **nền bất đồng bộ** (KHÔNG block request như youtube-import hiện tại), một instance duy nhất tại một thời điểm.
- Mỗi lần bắt đầu: đọc `learning-content.json` + `job-state.json` để phục hồi; khi resume: tiếp queue còn dở chứ không crawl lại từ đã xong.
- **Camoufox chỉ chạy trên máy dev**; bản build static không có crawler (nút UI cảnh báo "chỉ khả dụng ở chế độ dev").

## 3. Components

### 3.1 `scripts/cambridge-crawl-plugin.mjs` (vite plugin)
Middleware `/api/cambridge-crawl/*`, chỉ cho `method` đúng và trả JSON. Endpoints:

- `GET /status` → trạng thái job: `idle | running | paused | stopping | finished | error`, queue stats theo level (`pending/done/failed`), tiến trình (từ đã xong / tổng), `lastWords` (log vài từ gần nhất), công suất hiện tại (words/phút), error hiện tại.
- `POST /start` body `{ levels?, limit?, concurrency?, delayMs? }` → tạo job, trả `status`. Lỗi `409` nếu đang chạy.
- `POST /pause` → đánh dấu paused (chờ từ in-flight xong mới dừng lấy từ mới). `409` nếu không chạy.
- `POST /resume` → tiếp tục từ checkpoint.
- `POST /stop` → dừng hẳn (hủy; checkpoint đã ghi từng từ giữ lại).
- `GET /prompt?level=B2` → tạo **prompt dịch GD2** cho các từ đã `cambridge-ready` ở level đó (hoặc tất cả theo thứ tự cao→thấp), trả plain text để copy.

Chung: module `job-state` đọc/ghi JSON atomic (ghi file tạm rồi rename) để tránh hỏng file giữa chừng.

### 3.2 `scripts/cambridge-crawl-job.mjs` (crawler)
- Dùng Crawlee `PlaywrightCrawler` + launcher `camoufox`, cấu hình đã chứng minh: `retryOnBlocked:false`, `sessionPoolOptions:{blockedStatusCodes:[]}`, `browserPoolOptions:{useFingerprints:false}`, `launchOptions({headless:true, os:'macos', humanize:true})`, `ctx.handleCloudflareChallenge()`, poll `.entry-body` tối đa 12×2.5s.
- Extractor GD1: `.headword .pos .pron .ipa` (UK/US), từng `.ddef_block` → `.def` + `.ddef-info`/`.epp-xref` (CEFR badge A1–C2) + `.examp` (≤3). Kết quả mỗi từ: `{ url, ipa:{uk,us}, entries:[{pos, def, cefr, examples[]}] }` + `fetchedAt`.
- **Xử lý đa nghĩa theo level**: entry đầu tiên (chính) ghi CEFR + def + ví dụ; các senses phụ gộp vào `entries[]` để dùng sau.
- Concurrency giới hạn 1–3 (Camoufox tốn RAM); delay giữa các từ theo config.
- Sau mỗi từ: ghi `learning-content.json` (ghi đè record tương ứng, `status:'cambridge-ready'`, `cambridge` field) + cập nhật `job-state.json` + manifest (`cambridgeReady` count).
- Retry: thất bại 403 → retry 3 lần trước khi đánh `cambridge-error`; job không dừng vì 1 từ lỗi.

### 3.3 `src/features/enrichments/CambridgeCrawlPanel.tsx` (UI)
Panel mới cạnh `CambridgeEnrichmentPanel` (Settings → Bổ sung nội dung):
- **Khu A — Tổng quan**: số từ còn thiếu theo level (B2/B1/A2/A1), nút Start cùng tùy chọn `Bắt đầu từ level ≥` (dropdown), `Số từ giới hạn` (bỏ trống = hết), `Concurrency (1–3)`, `Delay (ms)`.
- **Khu B — Chạy**: nút Start / Pause / Resume / Stop theo trạng thái; progress bar (từ xong/tổng); counter theo level; tốc độ từ/phút; log 5–10 từ gần nhất dạng `B2 abandon ✓ · B1 ability ✓ · A2 a-matter ✗ (HTTP 403)`.
- **Khu C — GD2**: nút "Tạo prompt dịch (theo level)" → trả về text prompt sắp B2→B1→A2→A1 để copy/tải .txt (dùng cho chính `cambridge-ready` mới crawl); hướng dẫn dán kết quả về `CambridgeEnrichmentPanel` như cũ.
- Poll `/status` mỗi 1–2s khi job đang chạy; các nút disable đúng trạng thái; mọi lỗi HTTP hiện thông báo tiếng Việt rõ.

### 3.4 Module `scripts/cambridge-gd2-prompt.mjs`
Tạo prompt dịch thuần (giống `scripts/spike-gd2-prompt.md`), đầu vào = các từ đã `cambridge-ready`, **sắp theo level giảm dần rồi lemma**; format đối xứng (word/pos/def/vi) để trả về JSON import được qua `parseCambridgeImport`.

### 3.5 Gộp queue/ordering
Helper `buildCrawlQueue(records, catalogue, { levels?, limit? })`: lọc từ không có `cambridge` field, sắp `B2→B1→A2→A1` (rank giảm dần; không có C-level trong Oxford 3000 hiện tại) rồi `lemma` a-z.

## 4. Data flow

1. Người dùng bấm Start (với tùy chọn) → POST `/start` → plugin build queue từ learning-content.json + oxford-3000.json, ghi job-state, chạy job nền.
2. Với từng word: crawlee `enqueue` → Camoufox load → extract GD1 → `records.set(id, {...})` → ghi learning-content.json + job-state + manifest.
3. `/status` poll trả progress; pause/resume/stop đổi cờ trong job-state.
4. (GD2) Bấm "Tạo prompt dịch" → GET `/prompt` → copy → LLM ngoài → dán JSON về `CambridgeEnrichmentPanel` → import (đường sẵn có).

## 5. Rate limiting

- **Concurrency**: 1–3 browser Camoufox song song (mặc định 2). Đây là giới hạn thực tế nhất vì mỗi browser theo fingerprint riêng, tốn RAM ~300–500MB/instance.
- **Delay**: 250–3000ms chờ giữa các từ (mặc định 800ms); tránh đập WAF quá nhanh.
- Tốc độ ước tính: ~3–10 từ/phút → crawl hết ~2800 từ còn thiếu mất vài giờ → lý do phải có pause/resume + limit.

## 6. Pause / Resume / Stop

- **Pause**: cờ paused; vòng lặp dừng lấy word mới sau khi các từ in-flight xong; trạng thái `paused` rõ trên UI.
- **Resume**: đọc job-state, đẩy lại các word chưa done (trạng thái từng từ: `pending|in-flight|done|failed`); chạy tiếp. **Restart dev-server giữa chừng**: khi start/resume, job-state còn `pending` → tiếp tục đúng chỗ.
- **Stop**: hủy job (browser pool đóng), checkpoint giữ nguyên; UI quay về idle.

## 7. Xử lý lỗi

- Word thất bại (403/ERR): retry 3 lần lần lượt 1.2s·(1,2,3); trượt cả 3 → `cambridge-error` ghi `error`, job tiếp tục.
- Word không tồn tại trên Cambridge: cảnh báo "not found" → `cambridge-error` (không chặn queue).
- Restart máy/dev giữa chừng: job-state còn đó → resume kế được (không trỏng).
- Xung đột ghi file: mọi ghi `learning-content.json` tuần tự qua chuỗi checkpoint (như batch hiện tại), ghi atomic.
- `npm run dev` không chạy (bản build static): panel hiện thông báo "chỉ chạy khi mở bằng npm run dev".

## 8. Phụ thuộc & cấu hình mới

- `devDependencies` (bỏ `--no-save`): `crawlee`, `camoufox-js`. Chạy `npx camoufox-js fetch` lấy browser (ghi rõ trong README/dev guide).
- Không đổi production build; không cần server; không cần secret mới (đã loại Firecrawl key khỏi luồng này).
- Giữ `scripts/firecrawl-cambridge.mjs` + `crawl-cambridge-batch.mjs` làm phương án dự phòng CLI (không bị ảnh hưởng).
- Job-state để ở `.cambridge-crawl/job-state.json`, thêm vào `.gitignore` (không commit trạng thái chạy dang dở).

## 9. Testing

- **Đơn vị (vitest)**:
  - `buildCrawlQueue`: filter + thứ tự B2→B1→A2→A1; limit; loại từ đã có cambridge.
  - `GD2 prompt`: output chứa đủ word đã ready, thứ tự level đúng, format JSON import được.
  - Plugin endpoints: start khi đang chạy → 409; pause/resume/stop chuyển state đúng; `/prompt` trả văn bản.
  - job-state: read/write atomic, resume từ file còn pending, không phục hồi từ đã done.
- **Tích hợp (thủ công, không tự động)**: chạy `npm run dev` → Start vài từ (B2 trước) → thấy write learning-content.json đúng thứ tự → Pause/Resume → restart dev → Resume kế đúng → Stop. Kiểm chứng bằng `curl /api/cambridge-crawl/status`.
- **Không test UI crawler tự động** (Camoufox + Cloudflare không ổn định trong CI); bộ spike giữ làm tham chiếu.

## 10. Tiêu chí thành công

- Từ UI: start với level/limit/concurrency/delay, progress + log theo thời gian thực, pause/resume/stop hoạt động đúng, restart dev giữa chừng vẫn resume được.
- Crawl đúng thứ tự B2→B1→A2→A1, mỗi từ thành công có `cambridge` đầy đủ (ipa UK/US, def, CEFR, ví dụ, url, fetchedAt) và `status:'cambridge-ready'`.
- `learning-content.manifest.json` cập nhật `cambridgeReady` đúng sau khi kết thúc/pause.
- Prompt GD2 phát ra sắp theo level cao→thấp, import ngược về app hoạt động.
- Không làm vỡ test cũ (npm test / build).

## Assumptions / Quyết định đã chốt

- **Local-only** (như youtube-import); build static không crawl. *(đã chốt với user)*
- **GD1 tự động, GD2 thủ công ngoài** với prompt theo thứ tự level. *(đã chốt)*
- Thứ tự crawl **cao→thấp**: B2→B1→A2→A1.*(đã chốt)*
- Mặc định concurrency 2, delay 800ms, limit bỏ trống = hết.
- Oxford 3000 chỉ có A1/B1/A2/B2 → rank không cần C-level (mã giữ rank đủ để mở rộng).
- Chỉ crawl từ chưa có `cambridge` field (không đụng `aiLearning`/`definition` đã làm giàu).