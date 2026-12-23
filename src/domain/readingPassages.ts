import type { Word } from '../repositories/db';

export type PassageLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type PassageLevelFilter = 'All' | PassageLevel;

export type ReadingPassage = {
  id: string;
  level: PassageLevel;
  topic: string;
  title: string;
  titleVi: string;
  en: string;
  vi: string;
  source?: 'builtin' | 'ai' | 'wiki';
  sourceUrl?: string;
  createdAt?: number;
};

export type PassageToken = {
  value: string;
  isWord: boolean;
};

export const READING_PASSAGES: ReadingPassage[] = [
  {
    id: 'a1-morning-routine',
    level: 'A1',
    topic: 'Đời sống',
    title: 'A Simple Morning',
    titleVi: 'Một buổi sáng giản dị',
    en: 'Every morning, I wake up at seven o’clock. I open the window to let in fresh air and drink a glass of warm water. After that, I make a small breakfast with eggs, bread, and fruit. While I eat, I listen to quiet music and plan my day in a notebook. I always write down three important things to finish before evening. At eight o’clock, I walk to the bus stop near my home. The street is busy, but the cool morning wind makes me feel calm and ready for work.',
    vi: 'Mỗi sáng, tôi thức dậy lúc bảy giờ. Tôi mở cửa sổ để đón không khí trong lành và uống một cốc nước ấm. Sau đó, tôi tự làm bữa sáng nhỏ gồm trứng, bánh mì và trái cây. Trong lúc ăn, tôi nghe nhạc nhẹ và lên kế hoạch trong ngày vào một cuốn sổ. Tôi luôn ghi ra ba việc quan trọng cần hoàn thành trước buổi tối. Lúc tám giờ, tôi đi bộ ra trạm xe buýt gần nhà. Con phố khá đông đúc, nhưng làn gió mát buổi sáng giúp tôi thấy bình tĩnh và sẵn sàng cho công việc.',
  },
  {
    id: 'a1-weekend-market',
    level: 'A1',
    topic: 'Đời sống',
    title: 'Saturday at the Market',
    titleVi: 'Thứ Bảy ở khu chợ',
    en: 'On Saturday morning, my sister and I often visit the local market. We bring two cloth bags because we do not want to use plastic. The market is full of bright colors and friendly people. First, we buy fresh vegetables, tomatoes, and green apples from a kind farmer. Next, we stop at a small shop to taste sweet cakes and drink iced coffee. Sometimes we meet our neighbors and talk about the weather or our families. When we return home before noon, we cook lunch together and enjoy a happy weekend.',
    vi: 'Vào sáng thứ Bảy, tôi và chị gái thường ghé khu chợ địa phương. Chúng tôi mang theo hai chiếc túi vải vì không muốn dùng túi nhựa. Khu chợ tràn ngập màu sắc tươi sáng và những con người thân thiện. Đầu tiên, chúng tôi mua rau tươi, cà chua và táo xanh từ một bác nông dân tốt bụng. Tiếp theo, chúng tôi dừng lại ở một cửa hàng nhỏ để nếm bánh ngọt và uống cà phê đá. Đôi khi chúng tôi gặp hàng xóm và trò chuyện về thời tiết hay gia đình. Khi về nhà trước buổi trưa, hai chị em cùng nấu ăn và tận hưởng một cuối tuần vui vẻ.',
  },
  {
    id: 'a2-winter-morning',
    level: 'A2',
    topic: 'Du lịch',
    title: 'A Winter Morning in the Park',
    titleVi: 'Một buổi sáng mùa đông trong công viên',
    en: 'Last December, my friends and I took a short trip to a quiet mountain town. On our first morning, we woke up early and saw soft white snow covering every street and tree. After a quick hot breakfast, we put on thick coats and went to the central park. We laughed like children and had a fun snowball fight under the clear blue sky. Later, we walked to a cozy cafe near the lake to warm our hands with hot chocolate. Although the weather was very cold, it became one of my favorite travel memories.',
    vi: 'Tháng Mười Hai năm ngoái, tôi và nhóm bạn có một chuyến đi ngắn tới thị trấn nhỏ trên núi. Vào buổi sáng đầu tiên, chúng tôi dậy sớm và nhìn thấy lớp tuyết trắng mịn phủ kín mọi con phố và hàng cây. Sau bữa sáng nóng vội vàng, cả nhóm mặc áo khoác dày rồi đi ra công viên trung tâm. Chúng tôi cười đùa như trẻ con và chơi ném tuyết vui vẻ dưới bầu trời xanh trong. Sau đó, chúng tôi đi bộ đến một quán cà phê ấm cúng gần hồ để sưởi ấm tay bằng sô-cô-la nóng. Dù thời tiết rất lạnh, đó vẫn trở thành một trong những kỷ niệm du lịch tôi thích nhất.',
  },
  {
    id: 'a2-learning-habits',
    level: 'A2',
    topic: 'Học tập',
    title: 'Small Steps Every Day',
    titleVi: 'Những bước nhỏ mỗi ngày',
    en: 'When I first started learning English, I tried to study for three hours at a time. After one week, I felt tired and stopped practicing completely. Later, a teacher gave me much better advice: study for twenty minutes every day instead of waiting for a free weekend. Now I review ten vocabulary words on the bus, listen to a short story during lunch, and read one paragraph before sleep. These simple habits are easy to keep even on busy days. After several months, I feel much more confident when I read and speak.',
    vi: 'Khi mới bắt đầu học tiếng Anh, tôi cố gắng học liền ba tiếng mỗi lần. Chỉ sau một tuần, tôi thấy mệt mỏi và bỏ hẳn việc luyện tập. Sau đó, một giáo viên cho tôi lời khuyên tốt hơn nhiều: hãy học hai mươi phút mỗi ngày thay vì đợi đến cuối tuần rảnh rỗi. Giờ đây tôi ôn mười từ vựng trên xe buýt, nghe một mẩu chuyện ngắn lúc nghỉ trưa và đọc một đoạn văn trước khi ngủ. Những thói quen đơn giản này rất dễ duy trì ngay cả trong ngày bận rộn. Sau vài tháng, tôi thấy tự tin hơn hẳn khi đọc và nói.',
  },
  {
    id: 'b1-remote-work',
    level: 'B1',
    topic: 'Công việc',
    title: 'Working from Anywhere',
    titleVi: 'Làm việc từ bất cứ đâu',
    en: 'Over the past few years, remote work has changed the way many companies organize their teams. Employees no longer have to spend hours commuting in heavy traffic, which gives them more time for exercise, family, and personal projects. However, working from home also creates new challenges. Without a clear boundary between office hours and free time, some people find it difficult to relax at the end of the day. In addition, quick conversations that happen naturally in a shared office often need to be scheduled online. Successful teams usually solve these problems by setting clear goals, communicating openly, and respecting everyone’s time zone.',
    vi: 'Trong vài năm qua, làm việc từ xa đã thay đổi cách nhiều công ty tổ chức đội ngũ của mình. Nhân viên không còn phải tốn hàng giờ di chuyển giữa dòng xe đông đúc, nhờ vậy có thêm thời gian tập thể dục, bên gia đình và làm dự án cá nhân. Tuy nhiên, làm việc tại nhà cũng tạo ra những thách thức mới. Nếu không có ranh giới rõ ràng giữa giờ làm và thời gian nghỉ ngơi, nhiều người khó có thể thư giãn vào cuối ngày. Ngoài ra, những cuộc trao đổi nhanh vốn diễn ra tự nhiên tại văn phòng thường phải đặt lịch trước qua mạng. Các nhóm làm việc hiệu quả thường giải quyết điều này bằng cách đặt mục tiêu rõ ràng, giao tiếp cởi mở và tôn trọng múi giờ của nhau.',
  },
  {
    id: 'b1-smart-travel',
    level: 'B1',
    topic: 'Du lịch',
    title: 'Traveling Like a Local',
    titleVi: 'Du lịch như người bản địa',
    en: 'Many travelers try to visit as many famous landmarks as possible during a short vacation. While seeing popular places can be exciting, rushing from one stop to another often leaves people exhausted. A more relaxing approach is to slow down and experience daily life in the neighborhood where you stay. You can wake up without an alarm, ask residents where they buy their morning coffee, and explore small streets that do not appear in guidebooks. Learning even a few polite words in the local language immediately makes conversations warmer. In the end, meaningful memories usually come from genuine moments rather than a long checklist of photos.',
    vi: 'Nhiều du khách cố gắng ghé thăm càng nhiều địa danh nổi tiếng càng tốt trong một kỳ nghỉ ngắn. Dù tham quan các điểm phổ biến rất thú vị, việc vội vã chạy từ nơi này sang nơi khác thường khiến mọi người kiệt sức. Một cách tiếp cận thoải mái hơn là sống chậm lại và trải nghiệm nhịp sống hằng ngày ở khu phố nơi bạn lưu trú. Bạn có thể thức dậy không cần báo thức, hỏi người dân xem họ thường mua cà phê sáng ở đâu, và khám phá những con phố nhỏ không có trong sách hướng dẫn. Chỉ cần học vài câu lịch sự bằng ngôn ngữ địa phương cũng khiến cuộc trò chuyện trở nên ấm áp hơn. Cuối cùng, những kỷ niệm đáng nhớ thường đến từ các khoảnh khắc chân thật chứ không phải danh sách dài những bức ảnh.',
  },
  {
    id: 'b2-digital-focus',
    level: 'B2',
    topic: 'Công nghệ',
    title: 'Protecting Attention in a Connected World',
    titleVi: 'Giữ sự tập trung trong thế giới kết nối',
    en: 'Modern smartphones allow us to learn, communicate, and manage daily tasks with remarkable speed. Yet this constant connectivity carries a hidden cost: our attention is repeatedly interrupted by notifications, messages, and short videos designed to keep us scrolling. Research suggests that even brief distractions force the brain to work harder when switching back to complex tasks, reducing both creativity and memory retention. Rather than abandoning technology altogether, many professionals are adopting deliberate boundaries. They silence non-essential alerts, leave their phones in another room during deep work, and reserve fixed windows to check email. Reclaiming focus is less about strict discipline and more about designing an environment that supports thoughtful work.',
    vi: 'Điện thoại thông minh hiện đại cho phép chúng ta học hỏi, giao tiếp và quản lý công việc hằng ngày với tốc độ đáng kinh ngạc. Thế nhưng sự kết nối liên tục này đi kèm một cái giá âm thầm: sự chú ý của chúng ta liên tục bị gián đoạn bởi thông báo, tin nhắn và những video ngắn được thiết kế để giữ ta lướt mãi không dừng. Nhiều nghiên cứu cho thấy ngay cả sự xao nhãng ngắn cũng buộc não phải hoạt động vất vả hơn khi quay lại công việc phức tạp, làm giảm cả sự sáng tạo lẫn khả năng ghi nhớ. Thay vì từ bỏ hoàn toàn công nghệ, nhiều người đang chủ động thiết lập ranh giới rõ ràng: tắt các thông báo không cần thiết, để điện thoại ở phòng khác khi cần tập trung sâu và chỉ kiểm tra email vào những khung giờ cố định. Lấy lại sự tập trung không chỉ nằm ở kỷ luật khắc nghiệt, mà còn ở việc tạo ra một môi trường hỗ trợ công việc đòi hỏi tư duy.',
  },
  {
    id: 'b2-lifelong-learning',
    level: 'B2',
    topic: 'Học tập',
    title: 'Why Curiosity Outlasts Talent',
    titleVi: 'Vì sao sự tò mò bền bỉ hơn tài năng',
    en: 'People frequently assume that rapid progress in a new skill depends primarily on natural talent. However, long-term observation shows that curiosity and consistency often prove far more decisive. Learners who stay genuinely curious view mistakes not as evidence of failure, but as practical feedback that reveals what to adjust next. They ask better questions, seek diverse explanations, and connect unfamiliar concepts to knowledge they already trust. Over time, this flexible mindset builds resilience whenever progress slows down—which inevitably happens during any serious pursuit. While talent can offer an early advantage, sustained curiosity keeps a person improving long after initial motivation fades.',
    vi: 'Mọi người thường cho rằng việc tiến bộ nhanh ở một kỹ năng mới chủ yếu dựa vào năng khiếu bẩm sinh. Tuy nhiên, thực tế lâu dài cho thấy sự tò mò và tính kiên trì lại thường mang tính quyết định hơn hẳn. Những người học luôn giữ được sự tò mò chân thành không xem lỗi sai là bằng chứng của thất bại, mà coi đó là phản hồi thực tế giúp họ biết cần điều chỉnh điều gì tiếp theo. Họ đặt những câu hỏi hay hơn, tìm kiếm nhiều cách giải thích đa dạng và liên kết khái niệm mới với những kiến thức sẵn có. Theo thời gian, tư duy linh hoạt này xây dựng nên sự bền bỉ mỗi khi quá trình học chững lại — điều chắc chắn sẽ xảy ra với bất kỳ mục tiêu nghiêm túc nào. Tài năng có thể mang lại lợi thế ban đầu, nhưng chính sự tò mò bền bỉ mới giúp bạn tiến bộ ngay cả khi động lực ban đầu đã lắng xuống.',
  },
  {
    id: 'c1-ai-judgment',
    level: 'C1',
    topic: 'Công nghệ',
    title: 'Human Judgment in an Automated Era',
    titleVi: 'Sự phán đoán của con người trong kỷ nguyên tự động hoá',
    en: 'As automated systems become increasingly adept at synthesizing vast quantities of data, organizations face a subtle paradox: the easier it becomes to generate plausible recommendations, the more valuable discerning human judgment grows. Algorithms excel at identifying statistical patterns embedded in historical records, yet they remain blind to unspoken norms, shifting ethical expectations, and the long-term reputational consequences of an expedient decision. Consequently, effective leaders are reframing automation not as a substitute for accountability, but as a lens that sharpens inquiry. When professionals retain the discipline to question polished outputs, verify underlying assumptions, and articulate trade-offs transparently, technology amplifies institutional wisdom rather than quietly eroding it.',
    vi: 'Khi các hệ thống tự động ngày càng tinh thông trong việc tổng hợp khối lượng dữ liệu khổng lồ, các tổ chức phải đối mặt với một nghịch lý tinh vi: việc tạo ra những khuyến nghị nghe có vẻ hợp lý càng dễ dàng thì năng lực phán đoán sắc bén của con người lại càng trở nên quý giá. Thuật toán rất giỏi phát hiện các quy luật thống kê ẩn trong dữ liệu quá khứ, nhưng lại mù mờ trước những chuẩn mực bất thành văn, các kỳ vọng đạo đức đang thay đổi và hệ luỵ lâu dài về uy tín từ một quyết định mang tính tình thế. Vì vậy, những nhà lãnh đạo hiệu quả đang định vị lại tự động hoá không phải như thứ thay thế trách nhiệm giải trình, mà như một thấu kính giúp đặt câu hỏi sắc sảo hơn. Khi con người giữ được kỷ luật hoài nghi trước những kết quả bóng bẩy, kiểm chứng các giả định nền tảng và trình bày minh bạch sự đánh đổi, công nghệ sẽ khuếch đại trí tuệ tổ chức thay vì âm thầm bào mòn nó.',
  },
  {
    id: 'c1-urban-design',
    level: 'C1',
    topic: 'Xã hội',
    title: 'Designing Cities for Chance Encounters',
    titleVi: 'Thiết kế đô thị cho những cuộc gặp gỡ tình cờ',
    en: 'For decades, urban planning prioritized throughput above livability, widening arterial roads while relegating pedestrians to narrow, uninviting margins. In recent years, however, a growing body of civic research has highlighted the social cost of frictionless transit: when residents move exclusively between private homes, cars, and offices, informal trust across communities steadily declines. Cities that invest in shaded plazas, mixed-use neighborhoods, and reliable public transport do more than curb carbon emissions; they cultivate everyday spaces where strangers briefly share a bench, a queue, or a sidewalk. Although such fleeting interactions rarely seem consequential in isolation, collectively they weave the resilient civic fabric that helps societies withstand economic disruption and polarization.',
    vi: 'Trong nhiều thập kỷ, quy hoạch đô thị ưu tiên lưu lượng giao thông hơn chất lượng sống, mở rộng các trục đường chính đồng thời đẩy người đi bộ ra những lối đi hẹp và kém hấp dẫn. Tuy nhiên, những năm gần đây, ngày càng nhiều nghiên cứu xã hội chỉ ra cái giá của việc di chuyển hoàn toàn khép kín: khi cư dân chỉ đi lại giữa nhà riêng, ô tô và văn phòng, lòng tin tự nhiên giữa các thành viên trong cộng đồng dần suy giảm. Những thành phố đầu tư vào quảng trường rợp bóng cây, khu dân cư đa chức năng và giao thông công cộng đáng tin cậy không chỉ cắt giảm phát thải carbon; họ còn nuôi dưỡng những không gian thường nhật nơi người lạ tạm chia sẻ một băng ghế, một hàng chờ hay một vỉa hè. Dù những tương tác thoáng qua ấy hiếm khi có vẻ trọng đại nếu xét riêng lẻ, khi cộng hưởng lại chúng dệt nên kết cấu xã hội bền vững giúp cộng đồng trụ vững trước biến động kinh tế và sự phân cực.',
  },
  {
    id: 'c2-nuance-of-translation',
    level: 'C2',
    topic: 'Ngôn ngữ',
    title: 'The Quiet Ethics of Translation',
    titleVi: 'Đạo đức thầm lặng của nghề dịch thuật',
    en: 'To characterize translation as mere lexical substitution is to mistake a living act of interpretation for a mechanical inventory. Every language carves reality along distinct cultural fissures, conferring emotional resonance, irony, or social deference upon words whose dictionary equivalents appear deceptively neutral. The conscientious translator therefore inhabits an uneasy threshold, compelled simultaneously to honor the cadence and strangeness of the source while rendering it legible to an unfamiliar readership. Excessive domestication flattens alterity into comforting cliché; rigid literalism, by contrast, leaves the prose ossified and opaque. What endures in an accomplished translation is neither transparency nor fidelity in isolation, but a calibrated hospitality—an invitation that preserves enough friction for readers to perceive another mind at work.',
    vi: 'Xem dịch thuật đơn thuần là sự thay thế từ vựng chẳng khác nào nhầm lẫn một hành vi diễn giải sống động với một bản kiểm kê máy móc. Mỗi ngôn ngữ phân tách thực tại theo những rãnh văn hoá riêng biệt, gán sắc thái cảm xúc, sự mỉa mai hay cung kính xã hội vào những từ vốn trông có vẻ trung tính trong từ điển. Bởi vậy, người dịch có lương tâm luôn đứng trên một ngưỡng cửa đầy trăn trở, vừa phải tôn trọng nhịp điệu và nét xa lạ của nguyên tác, vừa phải làm nó dễ tiếp nhận với độc giả chưa quen thuộc. Việc thuần hoá quá mức sẽ làm phẳng tính khác biệt thành lối sáo rỗng dễ chịu; ngược lại, sự bám chữ cứng nhắc khiến văn bản trở nên xơ cứng và tối nghĩa. Điều còn đọng lại ở một bản dịch xuất sắc không nằm riêng ở sự mượt mà hay lòng trung thành tuyệt đối, mà ở sự hiếu khách có chừng mực — một lời mời vẫn giữ đủ độ ma sát để người đọc cảm nhận được một tâm thức khác đang vận động.',
  },
  {
    id: 'c2-architecture-of-memory',
    level: 'C2',
    topic: 'Triết học',
    title: 'Memory as Reconstruction',
    titleVi: 'Ký ức như một sự tái kiến tạo',
    en: 'Popular intuition still pictures memory as an immutable archive, tucked safely away until curiosity prompts us to retrieve an untouched recording. Contemporary cognitive science, however, paints a far more provisional portrait: recollection is less an act of playback than an ongoing rehearsal in which the present quietly edits the past. Each time an event is recalled, emotional mood, subsequent knowledge, and the tacit demands of the listener subtly reshape its contours before it is stored anew. Paradoxically, this plasticity is not merely a liability; it equips human beings to distill coherent narratives from chaotic experience and recalibrate expectations against shifting circumstances. Our past remains authoritative precisely because it is never entirely finished.',
    vi: 'Trực giác phổ thông vẫn hình dung ký ức như một kho lưu trữ bất biến, được cất giữ an toàn cho tới khi sự tò mò khiến ta mở lại một bản ghi nguyên vẹn. Thế nhưng khoa học nhận thức đương đại lại phác hoạ một bức tranh mang tính tạm thời hơn nhiều: sự hồi tưởng không hẳn là phát lại, mà là một buổi diễn tập liên tục nơi hiện tại âm thầm biên tập quá khứ. Mỗi lần một sự kiện được gọi lại, tâm trạng hiện thời, những hiểu biết đến sau và kỳ vọng ngầm của người nghe đều khẽ uốn nắn đường nét của nó trước khi ký ức được lưu trữ lại. Nghịch lý thay, tính mềm dẻo này không đơn thuần là khiếm khuyết; nó trang bị cho con người khả năng chắt lọc mạch truyện mạch lạc từ trải nghiệm hỗn độn và điều chỉnh kỳ vọng trước hoàn cảnh đổi thay. Quá khứ vẫn có sức nặng dẫn dắt chúng ta chính bởi nó chưa bao giờ thực sự khép lại.',
  },
];

export function filterPassagesByLevel(passages: ReadingPassage[], level: PassageLevelFilter): ReadingPassage[] {
  if (level === 'All') return passages;
  return passages.filter((item) => item.level === level);
}

export function tokenizePassage(text: string): PassageToken[] {
  const tokens: PassageToken[] = [];
  const regex = /[A-Za-z]+(?:[’'][A-Za-z]+)?|[^A-Za-z]+/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const value = match[0];
    tokens.push({ value, isWord: /^[A-Za-z]/.test(value) });
  }
  return tokens;
}

const cleanLemma = (lemma: string) => lemma.replace(/[¹²³]/g, '').trim().toLowerCase();

export function buildWordLookup(words: Word[]): Map<string, Word> {
  const map = new Map<string, Word>();
  for (const word of words) {
    const key = cleanLemma(word.lemma);
    if (key && !map.has(key)) {
      map.set(key, word);
    }
  }
  return map;
}

export function lookupWordToken(rawToken: string, lookup: Map<string, Word>): Word | undefined {
  const normalized = rawToken.replace(/[’]/g, "'").toLowerCase();
  const base = normalized.split("'")[0];
  const candidates = [normalized, base];

  if (base.endsWith('ies') && base.length > 4) candidates.push(`${base.slice(0, -3)}y`);
  if (base.endsWith('es') && base.length > 4) candidates.push(base.slice(0, -2), base.slice(0, -1));
  if (base.endsWith('s') && base.length > 3) candidates.push(base.slice(0, -1));
  if (base.endsWith('ied') && base.length > 4) candidates.push(`${base.slice(0, -3)}y`);
  if (base.endsWith('ed') && base.length > 4) {
    candidates.push(base.slice(0, -2), base.slice(0, -1));
    if (base.at(-3) === base.at(-4)) candidates.push(base.slice(0, -3));
  }
  if (base.endsWith('ing') && base.length > 5) {
    const stem = base.slice(0, -3);
    candidates.push(stem, `${stem}e`);
    if (stem.at(-1) === stem.at(-2)) candidates.push(stem.slice(0, -1));
  }

  for (const candidate of candidates) {
    const found = lookup.get(candidate);
    if (found) return found;
  }
  return undefined;
}

export function countWords(text: string): number {
  return (text.match(/[A-Za-z]+(?:[’'][A-Za-z]+)?/g) ?? []).length;
}
