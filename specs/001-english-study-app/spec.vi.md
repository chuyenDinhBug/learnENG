# Đặc tả tính năng: Ứng dụng học tiếng Anh

**Feature Branch**: `001-english-study-app`

**Ngày tạo**: 2026-08-29

**Trạng thái**: Draft

**Bản nguồn triển khai**: [spec.md](spec.md) (English). Tài liệu này là bản tiếng Việt tương ứng để review.

## Kịch bản người dùng & kiểm thử *(bắt buộc)*

### User Story 1 - Ôn một bộ từ vựng (Ưu tiên: P1)

Người học mở bộ 3.000 từ có sẵn, nhận các từ đến hạn ôn, và hoàn thành một phiên flashcard theo
spaced repetition. Họ xem được từ, thông tin học tập, ảnh/GIF minh hoạ nếu có, rồi tự đánh giá mức
độ nhớ.

**Lý do ưu tiên**: Vòng lặp ôn tập tin cậy là giá trị tối thiểu của sản phẩm và tạo dữ liệu tiến độ
cho toàn bộ phần còn lại.

**Kiểm thử độc lập**: Người học mới có thể hoàn thành một phiên ôn với bộ từ có sẵn, gửi mức đánh
giá nhớ, và thấy trạng thái đến hạn tiếp theo của từ được thay đổi.

**Tình huống chấp nhận**:

1. **Cho trước** người học có từ đến hạn, **Khi** họ bắt đầu phiên ôn từ vựng, **Thì** hệ thống lần
   lượt hiển thị từ đến hạn và lưu mức đánh giá nhớ cho từng từ.
2. **Cho trước** người học đã đánh giá một flashcard, **Khi** gửi đánh giá, **Thì** hệ thống cập
   nhật lần đến hạn kế tiếp và không hiện lại từ đó trong cùng phiên trừ khi người học chọn xem lại.
3. **Cho trước** người học đang xem một từ, **Khi** từ đó có minh hoạ, **Thì** họ có thể xem ảnh/GIF
   mà không bị rời khỏi luồng ôn tập.
4. **Cho trước** một từ có tham chiếu từ điển, **Khi** người học mở tham chiếu đó, **Thì** họ truy
   cập được phát âm, ví dụ và visual khả dụng, trong đó ví dụ tiếng Anh có nghĩa Việt và nguồn rõ ràng.

---

### User Story 2 - Học từ trong ngữ cảnh (Ưu tiên: P2)

Người học đọc truyện ngắn, bài viết ngắn hoặc trích dẫn sách có mạch chính bằng tiếng Việt và chêm
tự nhiên các từ tiếng Anh đã chọn. Họ có thể mở nghĩa, tự đánh giá mức nhớ và để kết quả góp vào
lịch ôn.

**Lý do ưu tiên**: Tiếp xúc trong ngữ cảnh bổ sung cho flashcard, giúp người học hiểu cách dùng từ
thay vì chỉ nhớ bản dịch tách rời.

**Kiểm thử độc lập**: Người học mở được một bài đọc, nhận diện mọi từ tiếng Anh được chêm, xem thông
tin học tập, rồi hoàn tất bài với tiến độ của các từ được cập nhật.

**Tình huống chấp nhận**:

1. **Cho trước** một bài đọc đã chọn, **Khi** người học bấm hoặc focus vào từ tiếng Anh được chêm,
   **Thì** hệ thống hiện thông tin học tập mà không làm mất vị trí đọc.
2. **Cho trước** người học hoàn tất bài đọc, **Khi** họ gửi đánh giá nhớ cho các từ, **Thì** hệ
   thống lưu kết quả cho từng từ theo cùng lịch spaced repetition.

---

### User Story 3 - Luyện dictation từ media (Ưu tiên: P2)

Người học chọn bài dictation từ video YouTube hoặc audio, chọn chế độ điền từ hoặc gõ cả câu, rồi
nhập nội dung nghe được. Họ có thể gõ tự do, dùng khung từ hoặc gợi ý chữ cái đầu; đồng thời tự chọn
việc phân biệt hoa/thường và dấu câu khi chấm.

**Lý do ưu tiên**: Dictation tạo vòng lặp luyện nghe riêng biệt với độ khó và phản hồi có thể điều
chỉnh.

**Kiểm thử độc lập**: Người học hoàn thành một bài ở từng chế độ trả lời, dùng từng kiểu gợi ý, và
nhận kết quả phù hợp với tuỳ chọn chấm đã chọn.

**Tình huống chấp nhận**:

1. **Cho trước** một bài media khả dụng, **Khi** người học chọn điền từ, **Thì** transcript chỉ có
   ô trống tại các từ cần trả lời và nhận câu trả lời ở từng ô.
2. **Cho trước** một bài media khả dụng, **Khi** người học chọn gõ cả câu, **Thì** họ có thể nhập
   toàn bộ câu và nhận phản hồi đối chiếu.
3. **Cho trước** người học chọn word bank hoặc gợi ý chữ cái đầu, **Khi** yêu cầu trợ giúp, **Thì**
   hệ thống chỉ hiện lượng gợi ý mà kiểu đó cho phép.
4. **Cho trước** tắt phân biệt hoa/thường và dấu câu, **Khi** câu trả lời chỉ khác ở các điểm đó,
   **Thì** hệ thống chấm đúng.

---

### User Story 4 - Duyệt và gắn minh hoạ cho từ (Ưu tiên: P3)

Người học có thể duyệt visual media trong lúc học một từ và gắn ảnh/GIF phù hợp, để flashcard ở các
lần ôn sau hiển thị minh hoạ đó.

**Lý do ưu tiên**: Liên tưởng bằng hình có thể cải thiện ghi nhớ, nhưng vòng lặp học cốt lõi vẫn có
giá trị khi không có tính năng này.

**Kiểm thử độc lập**: Người học tìm visual cho một từ, gắn nó, và xác nhận visual xuất hiện khi ôn
lại flashcard của từ đó.

**Tình huống chấp nhận**:

1. **Cho trước** người học đang xem một từ, **Khi** họ duyệt media và chọn kết quả, **Thì** kết quả
   được gắn với từ và hiện trong các lần ôn sau.
2. **Cho trước** từ đã có minh hoạ, **Khi** người học thay hoặc gỡ nó, **Thì** các lần ôn sau hiện
   trạng thái đã cập nhật.

---

### User Story 5 - Nghe từ trong video thực tế (Ưu tiên: P3)

Người học mở panel tuỳ chọn “Dùng trong thực tế” từ một từ vựng và xem clip ngắn trong ngữ cảnh mà
từ đó được nói. Họ chọn được accent tiếng Anh khả dụng, đọc caption đi kèm, đổi tốc độ phát và chuyển
clip mà không rời flashcard hoặc mở trang mới.

**Lý do ưu tiên**: Clip thật kết nối phát âm, nhịp điệu và cách dùng thực tế, nhưng là phần nâng cao
chứ không phải điều kiện để vòng lặp ôn hoạt động.

**Kiểm thử độc lập**: Với từ có clip, người học mở panel trong app, phát clip có từ đó, đọc caption,
đổi tốc độ và chuyển clip khác mà không mất vị trí ôn.

**Tình huống chấp nhận**:

1. **Cho trước** một từ có usage clip, **Khi** người học mở panel, **Thì** hệ thống hiện player trong
   app và clip có caption chứa từ được chọn.
2. **Cho trước** usage clip đang phát, **Khi** người học đổi tốc độ hoặc chuyển clip trước/sau,
   **Thì** thiết lập/clip mới có hiệu lực mà không điều hướng rời phiên ôn.
3. **Cho trước** không có clip phù hợp, **Khi** người học mở panel, **Thì** hệ thống giải thích rõ và
   flashcard còn lại vẫn dùng được.

### Trường hợp biên

- Không có từ đến hạn: giải thích rõ trạng thái và đề xuất hành động học tiếp theo, không bịa ra thẻ ôn.
- Một từ thiếu minh hoạ, định nghĩa hoặc bài đọc: luồng ôn vẫn dùng được và chỉ bỏ nội dung không có.
- Nguồn từ điển không hiển thị được trong app hoặc tạm thời không khả dụng: người học nhận thông báo
  trạng thái rõ ràng ngay trong app và vẫn hoàn thành được phiên ôn cốt lõi mà không điều hướng.
- Media, minh hoạ hoặc mạng không khả dụng: giữ phần đã nhập khi có thể và nêu hành động khôi phục rõ ràng.
- Transcript có từ rút gọn, số hoặc từ lặp: việc chấm áp dụng nhất quán các tuỳ chọn hoa/thường và dấu câu.
- Đổi chế độ/tùy chọn trước khi nộp: hệ thống reset hoặc kiểm tra lại attempt để phản hồi khớp bài đang thấy.

## Yêu cầu *(bắt buộc)*

### Yêu cầu chức năng

- **FR-001**: Hệ thống PHẢI có bộ từ dựa trên danh sách Oxford 3000 chính thức hiện hành ở bản đầu.
  PHẢI lưu phiên bản danh sách, ngày lấy, URL nguồn, CEFR và loại từ khi danh sách chính thức có các
  dữ liệu này; KHÔNG ĐƯỢC gắn nhãn Oxford nếu không có quyền dùng nhãn/danh sách đó.
- **FR-002**: Hệ thống PHẢI cho người học bắt đầu phiên spaced-repetition gồm các từ đến hạn và lưu
  kết quả nhớ của mọi thẻ đã hoàn tất.
- **FR-003**: Hệ thống PHẢI tính và lưu trạng thái đến hạn kế tiếp của mỗi từ dựa trên kết quả nhớ.
- **FR-004**: Hệ thống PHẢI hiện thông tin học tập và ảnh/GIF đã gắn trong flashcard mà không buộc
  người học rời phiên ôn. Khi có, PHẢI cho mở tham chiếu từ điển của từ đó.
- **FR-005**: Hệ thống PHẢI cho phép duyệt media, gắn một ảnh/GIF, thay thế hoặc gỡ minh hoạ của từ.
- **FR-006**: Hệ thống PHẢI có bài đọc tiếng Việt chêm các từ tiếng Anh đã chọn, gồm truyện ngắn,
  bài viết ngắn hoặc trích dẫn sách; các từ chêm phải nhận diện và khám phá được.
- **FR-007**: Hệ thống PHẢI lưu đánh giá nhớ cho từ gặp trong bài đọc và áp dụng vào cùng lịch ôn
  như flashcard.
- **FR-008**: Hệ thống PHẢI có bài dictation từ YouTube và audio độc lập.
- **FR-009**: Hệ thống PHẢI có chế độ điền từ và cả câu cho bài có transcript phù hợp.
- **FR-010**: Hệ thống PHẢI có đúng ba kiểu gõ/gợi ý: gõ tự do, word bank (chính là “khung từ” bạn
  nêu), và gợi ý chữ cái đầu. Phản hồi phải nhất quán với kiểu đã chọn và KHÔNG ĐƯỢC coi word bank là
  một chế độ thứ tư riêng biệt.
- **FR-011**: Người học PHẢI tự chọn được việc hoa/thường và dấu câu có ảnh hưởng kết quả chấm hay không.
- **FR-012**: Hệ thống PHẢI chỉ ra phần đúng, thiếu hoặc khác trong câu trả lời, đồng thời giữ đáp án để xem lại.
- **FR-013**: Hệ thống PHẢI bảo vệ tiến độ và lựa chọn media khỏi mất ngoài ý muốn; xoá dữ liệu học phải xác nhận.
- **FR-014**: Luồng học cốt lõi PHẢI thao tác được bằng bàn phím, có nhãn và phản hồi dễ đọc.
- **FR-015**: Giao diện PHẢI bám ngôn ngữ thiết kế ở `references/Epub AI Reader/study-zone`: cảm giác
  bàn đọc ấm, amber chủ đạo, teal/clay tiết chế, card nổi nhẹ, điều khiển/pill bo tròn và icon nét.
- **FR-016**: Hệ thống PHẢI có light/dark mode và giữ tương phản, focus bàn phím, phản hồi dễ hiểu ở cả hai.
- **FR-017**: Nội dung học/bài đọc dài PHẢI có xử lý serif kiểu sách dễ đọc; điều hướng/điều khiển/trạng thái
  dùng sans-serif hiện đại, rõ ràng.
- **FR-018**: Trang học PHẢI làm rõ việc cần làm hôm nay: số từ đến hạn, tiến độ, nút bắt đầu chính và
  thông tin phụ về streak hoặc độ chính xác.
- **FR-019**: Phiên flashcard/dictation tập trung PHẢI ẩn điều hướng không cần thiết, giữ lối thoát rõ ràng,
  và hiện phím tắt khi chúng giúp thao tác desktop nhanh hơn.
- **FR-020**: Dictation PHẢI giữ thứ tự nghe → gõ → đối chiếu; kết quả PHẢI xuất hiện trong ngữ cảnh,
  không buộc người học suy đoán thay đổi ở màn hình khác.
- **FR-021**: Mỗi lựa chọn đánh giá flashcard PHẢI nêu khoảng ôn dự kiến tiếp theo.
- **FR-022**: Hệ thống PHẢI thể hiện nguồn và mức sẵn sàng của bài dictation, gồm trạng thái transcript
  đã được rà soát khi biết được thông tin này.
- **FR-023**: Với mỗi từ Oxford 3000 phù hợp, app dùng cá nhân PHẢI ưu tiên Cambridge Dictionary
  làm tham chiếu trực tiếp cho phát âm UK/US, audio khả dụng, ví dụ tiếng Anh và minh hoạ khả dụng.
  PHẢI hiển thị tham chiếu trong panel/modal ngay trong app, không mở tab mới hoặc điều hướng rời
  luồng học hiện tại, và ghi nguồn Cambridge rõ ràng.
- **FR-024**: Mọi ví dụ từ điển tiếng Anh hiển thị cho người học PHẢI có nghĩa tiếng Việt. Giao diện
  PHẢI phân biệt bản dịch do nguồn cung cấp với bản dịch của dự án khi biết được sự khác biệt này.
- **FR-025**: Hệ thống PHẢI tối thiểu hoá nội dung từ điển bên thứ ba được lưu. PHẢI ưu tiên link
  nguồn trực tiếp hoặc nhúng thay vì sao chép định nghĩa, audio, ví dụ hoặc ảnh vào storage; chỉ giữ
  metadata tham chiếu tối thiểu và dữ liệu thuộc về người học.
- **FR-026**: Hệ thống PHẢI có trạng thái không khả dụng rõ ràng ngay trong app khi không hiển thị
  được tham chiếu từ điển inline. KHÔNG ĐƯỢC mở trang/tab bên ngoài và không được chặn phiên
  flashcard của người học.
- **FR-027**: Hệ thống PHẢI có panel tuỳ chọn “Dùng trong thực tế” ngay trong app cho mỗi từ vựng.
  PHẢI tìm trong trải nghiệm YouGlish tiếng Anh được nhúng bằng từ đã chọn, và hiển thị usage clip
  YouTube ngắn khả dụng cùng caption khớp, không mở trang/tab mới.
- **FR-028**: Panel usage video PHẢI cho chọn accent tiếng Anh khả dụng, đổi tốc độ và chuyển giữa
  các clip khả dụng mà vẫn giữ trạng thái flashcard hiện tại.
- **FR-029**: Hệ thống PHẢI stream usage clip từ nguồn nhúng và KHÔNG ĐƯỢC tải/lưu file video. Có thể
  chỉ lưu tuỳ chọn của người học và metadata nguồn tối thiểu.
- **FR-030**: Panel usage video PHẢI là tuỳ chọn và bền vững: clip không có, bị chặn hoặc không phù
  hợp phải có trạng thái rõ ràng trong app và không làm gián đoạn việc ôn từ.

### Thực thể chính

- **Bộ từ vựng**: Tập từ có tên, nguồn gốc và trạng thái sẵn sàng.
- **Từ vựng**: Từ, thông tin học tập được phê duyệt, ngữ cảnh sử dụng và minh hoạ tuỳ chọn.
- **Tham chiếu từ điển**: Tham chiếu có nguồn và xét quyền sử dụng cho một từ, có thể cung cấp phát
  âm UK/US, audio, ví dụ và visual.
- **Bản ghi ôn tập**: Kết quả nhớ và trạng thái đến hạn của một người học với một từ.
- **Bài đọc ngữ cảnh**: Nội dung có mạch tiếng Việt và các từ tiếng Anh được liên kết.
- **Liên kết hình ảnh**: Ảnh/GIF do người học chọn cho từ vựng.
- **Usage clip**: Đoạn video ngắn được nhúng, có nguồn, trong đó một từ vựng được nói, kèm caption và
  thông tin accent khả dụng.
- **Bài dictation**: Hoạt động nghe có media, transcript và các phần trả lời.
- **Lần làm dictation**: Chế độ, gợi ý, tuỳ chọn chấm, câu trả lời và kết quả của người học.

## Tiêu chí thành công *(bắt buộc)*

### Kết quả đo lường được

- **SC-001**: Người học mới hoàn thành 10 flashcard trong tối đa 5 phút, không tính thời gian chủ động đọc kỹ.
- **SC-002**: Ít nhất 90% người thử nghiệm tìm được từ đến hạn, đánh giá thẻ và hiểu lịch ôn kế tiếp không cần trợ giúp.
- **SC-003**: Ít nhất 90% câu trả lời dictation được chấm nhất quán với chế độ, gợi ý và tuỳ chọn chấm đã chọn.
- **SC-004**: Ít nhất 90% người thử nghiệm hoàn thành một bài điền từ và một bài cả câu ngay lần đầu,
  không cần trợ giúp điều hướng.
- **SC-005**: Trong điều kiện mạng hỗ trợ, 95% người học mở được phiên ôn/bài dictation và bắt đầu tương tác trong 3 giây.
- **SC-006**: Mọi tình huống chấp nhận kiểm chứng được mà không làm mất tiến độ ôn đã lưu trong sử dụng bình thường.
- **SC-007**: Ít nhất 95% bộ 3.000 từ có provenance từ danh sách chính thức và tham chiếu từ điển dùng
  được, hoặc có trạng thái không khả dụng được báo rõ.
- **SC-008**: Mọi ví dụ từ điển tiếng Anh xuất hiện trong luồng học hoàn chỉnh đều có nghĩa Việt và nguồn hiển thị rõ.
- **SC-009**: Với từ có usage clip, ít nhất 90% người thử nghiệm phát được clip, nhận diện từ mục tiêu
  trong caption và quay lại đúng flashcard mà không cần trợ giúp.

## Giả định

- Đây là phạm vi sản phẩm đầu tiên; tự tạo và import từ vựng được để cho feature sau.
- Bản đầu phục vụ một người học cá nhân, chỉ dùng riêng tư; phát hành công khai, phân phối lại, giáo
  viên, lớp học và cộng tác ngoài phạm vi.
- Bộ từ, bài đọc, trích dẫn, media và minh hoạ đều phải có quyền hiển thị/liên kết phù hợp và ghi nguồn khi cần.
- Tích hợp Cambridge mặc định chỉ trình bày nguồn trực tiếp trong view app đang mở, và giữ metadata
  tối thiểu để định vị/ghi nguồn. Crawl hàng loạt hoặc sao chép cục bộ entry, audio, ví dụ và ảnh
  Cambridge nằm ngoài phạm vi của MVP dùng cá nhân; chỉ xem xét lại khi app được phân phối.
- Trải nghiệm usage video mặc định dùng tìm kiếm YouGlish được nhúng cho từ đã chọn. Đây là tính năng
  tuỳ chọn, stream từ nguồn và không đảm bảo mọi từ đều có clip.
- Bài YouTube/audio chỉ khả dụng khi phát được và có transcript dùng được; nguồn không khả dụng phải báo cách khôi phục.
- `references/Epub AI Reader` là nền tảng thiết kế cho implementation plan, gồm Study Zone, foundations và component dùng chung.
