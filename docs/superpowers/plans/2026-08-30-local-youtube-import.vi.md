# Kế hoạch triển khai import từ link YouTube trên local

> **Dành cho agent triển khai:** BẮT BUỘC dùng `superpowers:subagent-driven-development` hoặc `superpowers:executing-plans` để thực hiện từng task và cập nhật checkbox.

**Mục tiêu:** Người dùng dán một link YouTube, xem trước metadata cùng các câu dictation có timestamp và xác nhận lưu, không cần tự dán transcript.

**Kiến trúc:** Vite local cung cấp `POST /api/youtube-import`. Service Node gọi `yt-dlp` bằng `execFile`, chọn phụ đề tiếng Anh, chỉ tải nội dung WebVTT, dùng lại pipeline chia câu và trả preview an toàn cho React. UI chỉ lưu sau khi người dùng xác nhận và vẫn giữ form transcript thủ công.

**Công nghệ:** React 19, TypeScript 6, Vite 8 middleware, Node APIs, `yt-dlp` local, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-08-30-local-youtube-import-design.vi.md`

## Ràng buộc chung

- Chỉ chạy qua Vite development server trên local; chưa làm backend deploy.
- Không tải video hoặc audio.
- Chỉ nhận URL video YouTube có ID 11 ký tự.
- Ưu tiên phụ đề tiếng Anh thủ công, sau đó mới dùng phụ đề tự động.
- Đoạn luyện nhắm tới 10 từ, ưu tiên 7–12 từ, tối đa 15 từ; áp dụng cho cả bài có sẵn và bài import.
- Video tối đa 3.600 giây, timeout 45 giây và chỉ một import chạy tại một thời điểm.
- Không trả command output, biến môi trường, cookie hoặc đường dẫn local về trình duyệt.
- Luôn giữ form nhập SRT/WebVTT/timestamped transcript thủ công.
- Dùng tham số `execFile` cố định, không ghép input người dùng vào shell command.

## Task 1 — Service import local

- [ ] Viết `tests/unit/youtubeImportService.test.ts` trước, bao phủ URL hợp lệ/sai, ưu tiên track manual `en` → manual `en-*` → auto `en` → auto `en-*`, metadata mapping, VTT manual/auto, video quá 60 phút, thiếu caption, transcript lỗi, thiếu `yt-dlp` và timeout.
- [ ] Chạy `npm test -- --run tests/unit/youtubeImportService.test.ts`; xác nhận test đỏ do service chưa tồn tại.
- [ ] Tạo `scripts/youtube-import-service.mjs` với `YoutubeImportError`, `parseYoutubeUrl`, `selectEnglishCaption`, `importYoutubeUrl`.
- [ ] Gọi `yt-dlp` bằng `execFile` với `['--dump-single-json','--skip-download','--no-playlist','--no-warnings','--',canonicalUrl]`, timeout `45_000`, `maxBuffer` 2 MiB; dùng thư mục tạm riêng và xóa trong `finally`.
- [ ] Chỉ fetch URL WebVTT đã chọn; dùng `segmentSentenceVtt` cho manual và `segmentWordTimedVtt` cho auto; gắn ID tuần tự và validate timestamp.
- [ ] Chạy lại focused test; yêu cầu xanh toàn bộ.
- [ ] Commit `feat: add local youtube import service`.

## Task 2 — Endpoint Vite an toàn

- [ ] Viết `tests/unit/youtubeImportPlugin.test.ts` trước cho POST thành công, GET 405, body sai 400, body quá 2 KiB 413, request thứ hai khi đang chạy 429 và lỗi service được làm sạch.
- [ ] Chạy focused test và xác nhận đỏ.
- [ ] Tạo `scripts/youtube-import-vite-plugin.mjs`, inject được importer trong test, route đúng `/api/youtube-import`, JSON response UTF-8 và reset cờ busy trong `finally`.
- [ ] Đăng ký `youtubeImportPlugin()` trong `vite.config.ts`.
- [ ] Chạy `npm test -- --run tests/unit/youtubeImportPlugin.test.ts && npm run build`; yêu cầu pass.
- [ ] Commit `feat: expose local youtube import endpoint`.

## Task 3 — UI preview và xác nhận lưu

- [ ] Viết `tests/unit/dictationImportPanel.test.tsx` trước cho dán link, loading, preview, chưa lưu trước xác nhận, lưu sau xác nhận, retry lỗi và mở fallback transcript thủ công.
- [ ] Chạy focused test và xác nhận đỏ.
- [ ] Tạo `youtubeImportClient.ts` với `requestYoutubeImport(url, signal?)`, validate payload và chỉ hiển thị lỗi an toàn.
- [ ] Tạo `DictationImportPanel.tsx`: mặc định chỉ hiện URL + nút lấy thông tin; preview gồm thumbnail, title, channel, duration, nguồn caption, số câu và ba câu đầu.
- [ ] Nút `Lưu vào thư viện` gọi repository hiện tại rồi `onSaved`; disclosure phụ giữ toàn bộ form transcript thủ công.
- [ ] Sửa `DictationLibrary.tsx` để bài vừa lưu xuất hiện ngay trong nhóm `Tự chọn`; không mở trang/modal mới.
- [ ] Thêm CSS responsive bằng token Study Zone hiện có.
- [ ] Chạy focused tests và build; yêu cầu pass.
- [ ] Commit `feat: import dictation lessons from youtube links`.

## Task 4 — Chuẩn hóa đoạn dictation quanh 10 từ

- [ ] Viết test đỏ trong `dictationVttSegmenter.test.ts` và `dictationLibraryData.test.ts`: câu ngắn giữ nguyên; câu 20 từ chia 10/10; ưu tiên dấu câu gần mục tiêu; mọi đoạn tối đa 15 từ; giữ nguyên thứ tự từ và timestamp không chồng lấn.
- [ ] Tạo `normalizeDictationChunkLengths` trong `build-dictation-library.mjs` với target 10, preferred 7–12, hard max 15.
- [ ] Với câu dài, cân bằng số chunk bằng `Math.ceil(wordCount / 12)`, ưu tiên ranh giới dấu câu/mệnh đề trong 7–12 từ và chỉ fallback về kích thước cân bằng khi không có ranh giới tốt.
- [ ] Nội suy timestamp theo tỷ lệ vị trí từ, không mất/lặp từ, không tạo đoạn zero-duration.
- [ ] Dùng normalizer cho cả catalog có sẵn và service import mới; regenerate JSON thay vì sửa tay.
- [ ] Chạy focused tests và `npm run build:dictation-library`; yêu cầu mọi đoạn tối đa 15 từ.
- [ ] Commit `feat: keep dictation chunks near ten words`.

## Task 5 — Kiểm tra tích hợp local

- [ ] Thêm script `"check:youtube-import": "yt-dlp --version"`.
- [ ] Chạy script; nếu thiếu `yt-dlp`, dừng và xin quyền trước khi cài.
- [ ] Import thật video `Hi8Z1aQT3Lw`: xác nhận preview, nguồn caption, timestamp, lưu/mở/xóa bài.
- [ ] Kiểm tra link sai và video thiếu English caption; link được giữ và fallback thủ công xuất hiện.
- [ ] Chạy `npm test && npm run build`; yêu cầu không có test fail và build exit 0.
- [ ] Ghi bằng chứng thực tế vào cả hai bản spec rồi commit `docs: verify local youtube link import`.

Chi tiết interface, fixture và code mẫu chuẩn nằm trong bản kế hoạch tiếng Anh: `docs/superpowers/plans/2026-08-30-local-youtube-import.md`.
