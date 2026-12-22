# Vocab Study Zone

Ứng dụng web học tiếng Anh cá nhân: học từ vựng Oxford 3000 bằng flashcard theo lịch ôn FSRS và luyện nghe chép chính tả với video YouTube. Giao diện tiếng Việt, dữ liệu học lưu ngay trong trình duyệt, không cần server hay tài khoản.

## Mục lục

- [Tính năng](#tính-năng)
- [Công nghệ](#công-nghệ)
- [Cài đặt và chạy](#cài-đặt-và-chạy)
- [Biến môi trường](#biến-môi-trường)
- [Phạm vi của bản dev và bản build](#phạm-vi-của-bản-dev-và-bản-build)
- [Hướng dẫn sử dụng](#hướng-dẫn-sử-dụng)
- [Phím tắt](#phím-tắt)
- [Dữ liệu và sao lưu](#dữ-liệu-và-sao-lưu)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Scripts](#scripts)
- [Kiểm thử](#kiểm-thử)
- [Xử lý sự cố](#xử-lý-sự-cố)
- [Tài liệu thiết kế](#tài-liệu-thiết-kế)
- [Lưu ý bản quyền](#lưu-ý-bản-quyền)

## Tính năng

### Từ vựng

- Kho 3002 mục từ Oxford 3000, tìm kiếm và lọc theo cấp độ CEFR.
- Nghĩa tiếng Việt, phiên âm và audio UK/US, ví dụ, ngữ cảnh dùng.
- Học từ mới và ôn từ đến hạn theo thuật toán FSRS (`ts-fsrs`), chấm 4 mức: Lại, Khó, Được, Dễ.
- Gắn ảnh hoặc media cho từ; tìm ảnh qua Unsplash.
- Theo dõi chuỗi ngày học liên tiếp.

### Luyện nghe

- Thư viện bài có sẵn (TED) và nhập bài mới từ link YouTube.
- Phát từng câu, chỉnh tốc độ 0.5× / 0.75× / 1× / 1.25×.
- Nhiều cách gõ: cả câu, điền từ; gợi ý tự do, khung từ hoặc chữ đầu.
- So sánh đáp án theo từng từ.
- Che phụ đề trên video.
- Sửa nhanh phụ đề và mốc thời gian ngay trên màn hình luyện.
- Tra từ trong câu (Cambridge) và lưu vào bộ từ luyện nghe.
- Ẩn cột cài đặt, chuyển bố cục dọc hoặc ngang (video bên trái).

### Trợ lý AI (tuỳ chọn)

- Dùng API tương thích OpenAI: OpenAI, OpenRouter hoặc server chạy local.
- Sửa lỗi phụ đề, dịch phụ đề sang tiếng Việt, chú giải từ.
- Dịch tự động qua ChatGPT web (không cần API key, chỉ chạy ở bản dev).

### Khác

- Phím tắt tuỳ chỉnh, chế độ sáng/tối.
- Xuất và nhập bản sao lưu JSON.
- PWA: cài như một ứng dụng.

## Công nghệ

| Thành phần | Sử dụng |
|---|---|
| Giao diện | React 19, TypeScript |
| Build | Vite 8, `vite-plugin-pwa` |
| Lưu trữ | IndexedDB qua Dexie, `localStorage` cho tuỳ chọn |
| Lịch ôn | `ts-fsrs` |
| Tự động hoá trình duyệt | Playwright, Crawlee, Camoufox |
| Kiểm thử | Vitest, Testing Library, jsdom |

## Cài đặt và chạy

### Yêu cầu

| Phần mềm | Bắt buộc | Dùng cho |
|---|---|---|
| Node.js `^20.19.0` hoặc `>=22.12.0` | Có | Chạy và build |
| [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Không | Nhập bài nghe từ YouTube |
| Google Chrome (Windows dùng được Edge) | Không | ChatGPT web, tra Cambridge |

### Các bước

```bash
git clone https://github.com/nguyendat1811884/VocabNDictation.git
cd VocabNDictation
npm install
npm run dev
```

Mở địa chỉ Vite in ra terminal (mặc định `http://localhost:5173`). Lần mở đầu tiên app nạp kho từ vào IndexedDB nên mất vài giây.

Để nhập bài từ YouTube, cài yt-dlp (macOS: `brew install yt-dlp`) rồi kiểm tra:

```bash
npm run check:youtube-import
```

### Build

```bash
npm run build
npx vite preview
```

Kết quả nằm trong `dist/`.

## Biến môi trường

Tạo file `.env.local` ở thư mục gốc. File này đã được `.gitignore`, không commit lên git.

```dotenv
# Tìm ảnh cho từ vựng
UNSPLASH_ACCESS_KEY=

# Key mặc định cho Trợ lý AI khi chạy dev (model miễn phí của OpenRouter)
VITE_OPENROUTER_API_KEY=

# Chỉ cần khi chạy các script Firecrawl
FIRECRAWL_API_KEY=
```

Tất cả đều tuỳ chọn. Biến có tiền tố `VITE_` được đưa vào code phía trình duyệt; app chỉ đọc `VITE_OPENROUTER_API_KEY` ở chế độ dev.

Biến đặt trong shell:

| Biến | Ý nghĩa |
|---|---|
| `CHROME_PATH` | Đường dẫn tới trình duyệt Chromium |
| `YT_DLP_PATH` | Đường dẫn tới `yt-dlp` |
| `CRAWL_CONCURRENCY` | Số luồng của `firecrawl:cambridge` (mặc định 6) |

### Cách lấy key

Giao diện các trang này có thể thay đổi theo thời gian; hạn mức miễn phí xem trên trang của từng dịch vụ.

**Unsplash (`UNSPLASH_ACCESS_KEY`)**

1. Đăng ký hoặc đăng nhập tại https://unsplash.com/join.
2. Mở https://unsplash.com/oauth/applications, chọn **New Application**.
3. Đồng ý điều khoản API, đặt tên và mô tả ứng dụng.
4. Trong trang ứng dụng vừa tạo, mục **Keys**, sao chép **Access Key** (không cần Secret Key).

Ứng dụng mới ở chế độ Demo nên giới hạn số lượt gọi mỗi giờ khá thấp, đủ cho dùng cá nhân.

**OpenRouter (`VITE_OPENROUTER_API_KEY`)**

1. Đăng nhập tại https://openrouter.ai.
2. Mở https://openrouter.ai/settings/keys, chọn **Create Key**.
3. Sao chép key ngay (dạng `sk-or-...`), key chỉ hiện một lần.

App mặc định dùng model `openrouter/free`. Model miễn phí có giới hạn lượt gọi và chất lượng không ổn định.

**Firecrawl (`FIRECRAWL_API_KEY`)**

1. Đăng ký tại https://www.firecrawl.dev.
2. Mở https://www.firecrawl.dev/app/api-keys, sao chép key (dạng `fc-...`).

Chỉ cần khi chạy `npm run firecrawl:*`.

**OpenAI (không đặt trong `.env.local`)**

Muốn dùng OpenAI thay OpenRouter: tạo key tại https://platform.openai.com/api-keys (tính phí theo lượng dùng), rồi nhập trong **Cài đặt → Trợ lí AI**.

Sau khi sửa `.env.local`, khởi động lại `npm run dev`. Nếu trước đó đã lưu cấu hình AI trong Cài đặt thì cấu hình đã lưu được ưu tiên hơn key trong file. Không commit hay gửi key cho người khác.

## Phạm vi của bản dev và bản build

Một số tính năng chạy qua middleware của Vite dev server, nên **chỉ có khi `npm run dev`**:

| Tính năng | Endpoint |
|---|---|
| Nhập bài từ YouTube | `/api/youtube-import` |
| Tra từ Cambridge | `/api/cambridge-lookup` |
| Crawl Cambridge | `/api/cambridge-crawl` |
| ChatGPT web | `/api/chatgpt-web` |
| Tìm ảnh Unsplash | `/api/image-search` |

Mục "Công cụ nội dung" trong Cài đặt cũng chỉ hiện ở bản dev.

## Hướng dẫn sử dụng

### Học từ vựng

1. Mở **Kho từ**, tìm hoặc lọc theo cấp độ, chọn học từ mới.
2. Ở màn hình **Học**, bấm **Ôn ngay** khi có từ đến hạn.
3. Lật thẻ, sau đó chấm Lại / Khó / Được / Dễ. FSRS dựa vào đó để xếp lần ôn sau.

### Luyện nghe

1. Mở **Nghe**, chọn một bài hoặc nhập link YouTube có phụ đề tiếng Anh.
2. Nghe từng câu và gõ lại.
3. Nhấn `Enter` để kiểm tra. Nhấn `Enter` khi chưa gõ gì để xem đáp án.
4. Nhấn `Enter` lần nữa để sang câu tiếp theo.

### Cấu hình Trợ lý AI

Vào **Cài đặt → Trợ lí AI**, bật AI, nhập base URL, API key và model. Server local (`localhost`) không cần API key.

### Dùng ChatGPT web

Project mở một cửa sổ Chrome với profile riêng tại `~/.vocab-study/chatgpt-profile`. Đăng nhập ChatGPT một lần trong cửa sổ đó. Project không đọc hay lưu token, cookie. Tính năng phụ thuộc vào cấu trúc trang ChatGPT, nên có thể hỏng khi OpenAI đổi giao diện (selector nằm trong `scripts/chatgpt-web-driver.mjs`).

## Phím tắt

Đổi được trong **Cài đặt → Phím tắt**.

| Ngữ cảnh | Phím mặc định | Tác dụng |
|---|---|---|
| Luyện nghe | `Enter` | Kiểm tra / sang câu kế tiếp |
| Luyện nghe | `Tab` / `Shift+Tab` | Ô gõ sau / trước |
| Luyện nghe | `Control+R` (macOS, iOS), `Alt+R` (hệ khác) | Nghe lại |
| Luyện nghe | `Esc` | Đóng từ điển |
| Ôn tập | `Space` | Lật đáp án |
| Ôn tập | `1` `2` `3` `4` | Lại / Khó / Được / Dễ |
| Ôn tập | `←` / `→` | Ví dụ trước / sau |
| Ôn tập | `Esc` | Thoát phiên |

## Dữ liệu và sao lưu

- Từ, lịch ôn, lịch sử ôn và bộ từ nằm trong IndexedDB tên `vocab-study`.
- Dữ liệu gắn với từng trình duyệt và địa chỉ truy cập. Xoá dữ liệu trang hoặc đổi máy là mất nếu chưa sao lưu.
- Vào **Cài đặt** để xuất file JSON hoặc khôi phục. **Khôi phục sẽ thay thế toàn bộ dữ liệu trong IndexedDB.** Nên xuất bản hiện tại trước.
- Cấu hình AI (kể cả API key) lưu trong `localStorage` của trình duyệt.

Nội dung đi kèm app:

| File trong `public/data/` | Nội dung |
|---|---|
| `oxford-3000.json` | Danh sách từ |
| `learning-content.json` | Nghĩa, phiên âm, audio, ví dụ (khoảng 17 MB) |
| `learning-content.manifest.json` | Phiên bản nội dung; đổi file này thì app trộn lại dữ liệu |
| `ai-learning-content.json` | Nội dung học do AI tạo |
| `dictation/ted-lessons.json` | Bài nghe TED |

## Cấu trúc thư mục

```text
src/
  App.tsx          Màn hình chính và điều hướng
  app/             Service worker
  domain/          Logic thuần (lịch ôn, chấm chính tả, phím tắt)
  features/        ai, dictation, enrichments, review, settings
  repositories/    IndexedDB, sao lưu
scripts/           Vite plugin và script crawl, làm giàu dữ liệu
public/data/       Dữ liệu học
cambridge-gd2-output/  Nghĩa tiếng Việt theo từng sense Cambridge (theo lô)
tests/unit/        Unit test
specs/             Đặc tả ứng dụng ban đầu
docs/superpowers/  Đặc tả và kế hoạch theo tính năng
```

## Scripts

| Lệnh | Tác dụng |
|---|---|
| `npm run dev` | Chạy dev server |
| `npm run build` | Kiểm tra kiểu và build |
| `npm test` | Chạy unit test |
| `npm run lint` | ESLint cho `src` và `tests` |
| `npm run check:youtube-import` | Kiểm tra `yt-dlp` |
| `npm run build:dictation-library` | Tạo thư viện bài nghe từ file VTT trong `/tmp/vocab-dictation-vtt` |
| `npm run enrich:pronunciation` | Bổ sung phiên âm |
| `npm run enrich:content` | Bổ sung nội dung học |
| `npm run enrich:oxford-audio` | Bổ sung audio |
| `npm run firecrawl:check` | Thử crawl một từ qua Firecrawl |
| `npm run firecrawl:cambridge` | Crawl Cambridge theo lô qua Firecrawl |

Các script `enrich:*` và `firecrawl:*` ghi vào `public/data/`. Commit hoặc sao lưu trước khi chạy.

## Kiểm thử

```bash
npm test
```

Tại thời điểm viết: 440 test pass, `npm run build` thành công, `npm run lint` còn 4 lỗi và 8 cảnh báo chưa sửa.

## Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| Không nhập được bài YouTube | Đảm bảo đang chạy `npm run dev`, cài `yt-dlp`, video có phụ đề tiếng Anh |
| Báo không tìm thấy Chrome | Đặt `CHROME_PATH` |
| ChatGPT web không phản hồi | Đăng nhập lại trong cửa sổ Chrome riêng; kiểm tra selector |
| Báo chưa cấu hình AI | Bật AI và nhập key trong Cài đặt |
| Không tìm được ảnh | Đặt `UNSPLASH_ACCESS_KEY` rồi khởi động lại dev server |

## Tài liệu thiết kế

- [Đặc tả ứng dụng](specs/001-english-study-app/spec.vi.md)
- [Đặc tả theo tính năng](docs/superpowers/specs/)
- [Luyện nói (đang ở giai đoạn thiết kế, chưa triển khai)](docs/superpowers/specs/2026-12-19-speaking-practice-design.md)

## Lưu ý bản quyền

Dự án phục vụ học tập cá nhân. Một phần dữ liệu trong `public/data/` lấy từ Cambridge Dictionary và nguồn bên thứ ba, bản quyền thuộc về chủ sở hữu tương ứng. Cần xem lại điều khoản của các nguồn này trước khi công khai repo hoặc phân phối dữ liệu.
