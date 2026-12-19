# Import bài nghe từ link YouTube trên máy local

## Mục tiêu

Cho phép người học chỉ dán một URL YouTube để tạo bài dictation có thể luyện ngay, không cần tự dán transcript. Giai đoạn này chỉ hoạt động khi app chạy qua Vite development server trên máy cá nhân.

## Luồng sử dụng

1. Mở **Thêm video của bạn** và dán URL YouTube được hỗ trợ.
2. Bấm **Lấy thông tin video**.
3. App hiển thị tiêu đề, kênh, thumbnail, thời lượng, track phụ đề tiếng Anh được chọn và số câu luyện đã tạo.
4. Xác nhận **Lưu vào thư viện**. Bài được lưu trong dữ liệu local của người học và có thể xóa.
5. Nếu import tự động không khả dụng, form nhập transcript có timestamp hiện tại vẫn được giữ làm phương án dự phòng.

## Kiến trúc

Plugin Vite cung cấp endpoint `POST /api/youtube-import`. Endpoint kiểm tra và chuẩn hóa URL, sau đó gọi `yt-dlp` local bằng danh sách tham số cố định qua `execFile`; không ghép nội dung người dùng vào shell command. Tiến trình chỉ lấy JSON metadata và file phụ đề tiếng Anh, tuyệt đối không tải video hoặc audio.

Service ưu tiên phụ đề tiếng Anh thủ công, sau đó mới dùng phụ đề tự động. WebVTT được chuyển thành các câu có timestamp theo pipeline dictation hiện có, loại cue chỉ chứa âm thanh phi lời nói, kiểm tra thứ tự timestamp và trả về dữ liệu xem trước. React không nhận đường dẫn file local và chỉ lưu bài sau khi người dùng xác nhận.

Mỗi đoạn luyện nhắm tới 10 từ, ưu tiên 7–12 từ và không bao giờ vượt quá 15 từ. Câu tự nhiên ngắn được giữ nguyên. Câu dài ưu tiên ngắt ở dấu câu, ranh giới mệnh đề hoặc khoảng dừng gần mục tiêu nhất; nội suy timestamp theo tỷ lệ chỉ là fallback cuối. Chuẩn này áp dụng cho cả thư viện A2/B1 hiện có và mọi bài import mới.

## Giới hạn và an toàn

- Chỉ nhận URL video thuộc `youtube.com`, `youtube-nocookie.com`, `youtu.be` và video ID hợp lệ gồm 11 ký tự.
- Chỉ chạy một import tại một thời điểm, timeout 45 giây, giới hạn output, dùng thư mục tạm riêng cho từng request và luôn dọn dẹp sau khi xong hoặc lỗi.
- Từ chối video không truy cập được/private/giới hạn tuổi, video thiếu phụ đề tiếng Anh, transcript rỗng, timestamp chồng lấn và video dài quá 60 phút.
- Trả lỗi tiếng Việt ổn định; không lộ output command, cookie, biến môi trường hoặc đường dẫn filesystem.
- Máy phải có sẵn `yt-dlp`. Nếu thiếu, UI hiển thị hướng dẫn xử lý rõ ràng.
- Chưa làm backend deploy, tài khoản, cloud storage, Whisper, tải video/audio, import hàng loạt hoặc background queue trong giai đoạn này.

## Kiểm thử

- Unit test kiểm tra URL, thứ tự ưu tiên track phụ đề, chuyển đổi VTT, mapping metadata, giới hạn và mapping lỗi.
- Test endpoint Vite bằng process runner giả được inject; test không gọi YouTube.
- Component test cho preview, xác nhận lưu, loading, fallback và lỗi validation.
- Import thử một video công khai có caption trên local, sau đó chạy toàn bộ test và production build.

## Xác minh — 2026-08-30

- Điều kiện local: `yt-dlp 2026.08.19`; `npm run check:youtube-import` chạy thành công.
- Kiểm thử tích hợp tự động: 49/49 test trọng tâm đạt, bao phủ service import, adapter Vite, browser client, UI xem trước/xác nhận và màn luyện. Một test persistence riêng xác minh lưu, thay thế bài trùng ID và xóa đúng bài mà không làm mất bài import khác.
- Catalog: 8 bài có sẵn, 1.401 đoạn luyện, tối đa 15 từ mỗi đoạn và không có đoạn nào vượt hard limit.
- Cổng kiểm thử đầy đủ: 110/110 test đạt trên 28 file; production build TypeScript/Vite thành công.
- Import thật và browser smoke test: video `Hi8Z1aQT3Lw` được nhập với tên **A2 English Listening Practice - Coffee**, nguồn Listening Time, thời lượng 270 giây, dùng phụ đề tiếng Anh tự động (`automatic`, `en`). Service tạo 80 đoạn luyện có timestamp tuần tự. Browser hiển thị đúng metadata và ba đoạn mẫu, lưu thành thẻ `Tự chọn · 80 câu`, rồi mở màn luyện tại `segment 1`, `1 / 80`, với phụ đề mặc định tắt.
- Thẻ import hiện vẫn được giữ trong local storage để chờ xác nhận xóa rõ ràng. Trường hợp video không có caption tiếng Anh tiếp tục được bao phủ bằng test service/endpoint có dependency inject.
