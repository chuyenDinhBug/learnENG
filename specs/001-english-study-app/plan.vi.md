# Kế hoạch triển khai: Ứng dụng học tiếng Anh

**Branch**: `001-english-study-app` | **Ngày**: 2026-08-29 | **Bản nguồn**: [plan.md](plan.md)

Xây SPA local-first cho một người học: catalogue Oxford 3000 có phiên bản, FSRS xác định được và dữ
liệu học trong trình duyệt. Panel từ điển có hai tab trong app: **Học** native là mặc định, **Nguồn
Cambridge** là iframe tham khảo. YouGlish/YouTube là enrichment lazy, không được mở tab mới hay ngắt
phiên học.

- **Stack**: TypeScript, React/Vite, Router, Dexie/IndexedDB, FSRS, YouGlish/YouTube embed,
  Vitest, React Testing Library, Playwright, axe-core.
- **Data**: IndexedDB giữ catalogue, nội dung Học native có cấu trúc, state/log ôn, settings, metadata
  nguồn và URL media. Pipeline build-time cá nhân qua adapter ingest/dịch tạo nội dung native, không
  lưu HTML thô hay media binary; backup JSON do người dùng tự xuất/nhập.
- **Target**: browser desktop/mobile, PWA shell và ôn core offline; enrichment cần mạng.
- **Provider**: Oxford cho catalogue; adapter ingest/dịch cho tab Học native; Unsplash ảnh và Tenor
  GIF; Cambridge chỉ tab Nguồn iframe; YouGlish cho usage video.
- **Gate**: đạt learner outcome, provenance, privacy, accessibility và simplicity. Tab Học native
  vẫn dùng được độc lập; Cambridge có thể `blocked`/`unavailable` nhưng chỉ ảnh hưởng tab Nguồn.
  Provider có nội dung dịch native là hướng sau.

Cấu trúc: `src/` gồm app, component, feature catalogue/review/reading/dictation/enrichment, domain,
repository/styles/test; `public/data/` có manifest Oxford; `scripts/` ingest; `tests/` gồm unit,
component và e2e. Một SPA local-first giữ mọi panel trong route hiện tại.
