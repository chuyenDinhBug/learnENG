# Contract UI và provider

`DictionaryPanel` nhận `wordId`, có `loading | available | blocked | unavailable`, là drawer/modal
cùng route, close/Escape và không điều hướng ngoài app. `UsageClipPanel` nhận word/accent, lazy-mount
YouGlish, có `loading | ready | empty | error`, đóng là dừng/gỡ player, không lưu video.

`NativeLearningProvider.get(wordId)` trả sense, IPA/audio UK-US, ví dụ + nghĩa Việt/trạng thái dịch,
ảnh và provenance. `MediaProvider` tìm ảnh/GIF với `loading | ready | empty | error`; URL thủ công là
fallback.

`DictationSession` trả transcript readiness, segment range, playback rate, replay count, attempt
state, feedback có thể truy cập và action next/retry/skip. Khung từ chỉ gồm blank của segment và dùng
được bằng bàn phím.

`ReviewScheduler` nhận state/rating/thời gian và trả state + log bất biến. `DictationEvaluator` trả
diff/điểm/feedback theo mode, hint và option chấm; `word-bank` là “khung từ”.
