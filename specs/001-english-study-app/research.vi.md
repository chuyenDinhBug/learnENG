# Nghiên cứu

- **Data/lịch ôn**: IndexedDB qua Dexie và FSRS module thuần; `CardState` + `ReviewLog` append-only,
  truy vấn theo ngày đến hạn và học offline. Không LocalStorage/database host.
- **Oxford**: script build-time kiểm tra danh sách chính thức, sinh catalogue/manifest có phiên bản;
  không crawl lúc người học mở app.
- **Hai mode từ điển**: `DictionaryPanel` có tab **Học** native mặc định và tab **Nguồn Cambridge**
  thụ động. Pipeline ingest/dịch cá nhân tạo record có IPA/audio UK-US, sense, ví dụ + nghĩa Việt,
  ảnh và provenance cho tab Học. Chỉ tab Nguồn thử frame cùng route; DOM cross-origin không được đọc
  để xây dữ liệu native.
- **Media/dictation seed**: adapter Unsplash/Tenor tìm ảnh/GIF, fallback URL thủ công; seed có version
  cung cấp passage cùng bài YouTube/audio với transcript và segment đã review.
- **Usage clip**: lazy-mount YouGlish trong panel, có accent/tốc độ/trước-sau/đóng/loading/empty/error.
- **UI**: theo Study Zone: giấy ấm, amber, teal/clay, serif nội dung, sans controls, card/pill bo tròn.
