# Mô hình dữ liệu

`CatalogueManifest` giữ nguồn/phiên bản/checksum; `VocabularyItem` có stable Oxford ID; 
`NativeLearningContent` giữ sense, IPA/audio UK-US, ví dụ + nghĩa Việt/trạng thái dịch, ảnh và
provenance. `CardState` (index ngày đến hạn) cùng `ReviewLog` append-only giữ FSRS. Có
`ContextualPassage`, `DictationExercise`, `DictationAttempt`, `ExternalReference`, `VisualAssociation`
và `Settings`. Hint chỉ tự do/khung từ/chữ đầu; FSRS lưu config/version/timezone/session. Card đi
`new → learning → review`; attempt đi `draft → submitted → evaluated`.
