import { useEffect, useMemo, useRef, useState } from 'react';
import { sanitizeLessonText, type DictationLesson } from '../../domain/dictation';
import { parseTimedTranscript, type TranscriptFormat } from './transcriptImport';
import { saveImportedLesson } from './dictationRepository';
import { requestYoutubeImport, type YoutubeImportPreview } from './youtubeImportClient';
import { youtubeSegmentUrl } from './youtubeSegment';
import { isAiConfigured, loadAiConfig } from '../../domain/aiConfig';
import { correctSubtitles, wordDiff, type SubtitleFix } from '../ai/subtitleCorrection';
import { annotateLesson } from '../ai/wordAnnotation';
import { translateSegments } from '../ai/subtitleTranslation';
import { TranslationProgress } from './TranslationProgress';
import { chatGptWebChat } from '../ai/chatgptWebClient';
import { saveDictationTranslation } from './dictationTranslationRepository';
import type { TranslationCue } from '../../domain/subtitleTranslation';
import { lookupDictationWord } from './dictationVocabularyRepository';
import { toGloss } from './wordGloss';

const youtubeId = (value: string) => value.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/)?.[1];
const PREVIEW_START_CONFIRMATION_WINDOW_SECONDS = 0.8;

const durationLabel = (seconds: number) => {
  const wholeSeconds = Math.floor(seconds);
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor((wholeSeconds % 3600) / 60);
  const remainder = wholeSeconds % 60;
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}` : `${minutes}:${String(remainder).padStart(2, '0')}`;
};

const timeRange = (start: number, end: number) => `${durationLabel(start)} – ${durationLabel(end)}`;
const preciseTimeLabel = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const remainder = (seconds % 60).toFixed(3).padStart(6, '0');
  return `${minutes}:${remainder}`;
};
const importErrorMessage = (reason: unknown) => reason instanceof Error && 'isSafeForUser' in reason && reason.isSafeForUser === true
  ? reason.message
  : 'Không thể lấy phụ đề video lúc này.';

const randomPreviewIndexes = (count: number, random = Math.random): number[] => {
  if (count <= 5) return Array.from({ length: count }, (_, index) => index);
  return Array.from({ length: 5 }, (_, bucket) => {
    const start = Math.floor((bucket * count) / 5);
    const end = Math.floor(((bucket + 1) * count) / 5);
    return start + Math.floor(random() * Math.max(1, end - start));
  });
};

const timingError = (lesson: DictationLesson, durationSeconds: number): string => {
  for (let index = 0; index < lesson.segments.length; index += 1) {
    const segment = lesson.segments[index];
    if (segment.startSeconds < 0 || segment.endSeconds > durationSeconds)
      return `Segment ${index + 1} nằm ngoài thời lượng video.`;
    if (segment.endSeconds <= segment.startSeconds)
      return `Thời gian kết thúc segment ${index + 1} phải sau thời gian bắt đầu.`;
    const next = lesson.segments[index + 1];
    if (next && segment.endSeconds > next.startSeconds)
      return `Segment ${index + 1} đang chồng lên segment ${index + 2}.`;
  }
  return '';
};

type DictationImportPanelProps = {
  onSaved: (lesson: DictationLesson) => void;
  onClose: () => void;
};

export function DictationImportPanel({ onSaved, onClose }: DictationImportPanelProps) {
  const [url, setUrl] = useState('');
  const [preview, setPreview] = useState<YoutubeImportPreview>();
  const [previewIndexes, setPreviewIndexes] = useState<number[]>([]);
  const [activePreviewIndex, setActivePreviewIndex] = useState(0);
  const [showAllSegments, setShowAllSegments] = useState(false);
  const [editedSegmentIds, setEditedSegmentIds] = useState<Set<string>>(new Set());
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [currentPreviewTime, setCurrentPreviewTime] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [canRetryAutomaticImport, setCanRetryAutomaticImport] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [format, setFormat] = useState<TranscriptFormat>('srt');
  const [transcript, setTranscript] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiProgress, setAiProgress] = useState<[number, number]>([0, 0]);
  const [aiFixes, setAiFixes] = useState<SubtitleFix[] | null>(null);
  const [aiSelected, setAiSelected] = useState<Set<string>>(new Set());
  const [aiMessage, setAiMessage] = useState('');
  const [annBusy, setAnnBusy] = useState(false);
  const [annProgress, setAnnProgress] = useState<[number, number]>([0, 0]);
  const [annMessage, setAnnMessage] = useState('');
  const annControllerRef = useRef<AbortController | undefined>(undefined);
  const [trBusy, setTrBusy] = useState(false);
  const [trProgress, setTrProgress] = useState<[number, number]>([0, 0]);
  const [trMessage, setTrMessage] = useState('');
  const [trCues, setTrCues] = useState<TranslationCue[] | null>(null);
  const trControllerRef = useRef<AbortController | undefined>(undefined);
  const [aiUndo, setAiUndo] = useState<Map<string, string>>(new Map());
  const [fixedTextIds, setFixedTextIds] = useState<Set<string>>(new Set());
  const aiControllerRef = useRef<AbortController | undefined>(undefined);
  const controllerRef = useRef<AbortController | undefined>(undefined);
  const previewPlayerRef = useRef<HTMLIFrameElement>(null);
  const previewStartRef = useRef(0);
  const segmentLocatedRef = useRef(false);
  const seekCorrectionRequestedRef = useRef(false);

  const activeSegment = preview?.lesson.segments[activePreviewIndex];
  const visiblePreviewIndexes = showAllSegments
    ? preview?.lesson.segments.map((_, index) => index) ?? []
    : previewIndexes;
  const activeVisiblePosition = visiblePreviewIndexes.indexOf(activePreviewIndex);
  const previewSource = useMemo(
    () => preview && activeSegment
      ? youtubeSegmentUrl(
          preview.lesson.youtubeId,
          0,
          0,
          0,
        )
      : '',
    [preview?.lesson.youtubeId],
  );

  const previewPlayerCommand = (func: string, args: unknown[] = []) =>
    previewPlayerRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      '*',
    );

  const playSegmentAtIndex = (index: number) => {
    const segment = preview?.lesson.segments[index];
    if (!segment || !previewPlayerRef.current) return;
    previewStartRef.current = segment.startSeconds;
    segmentLocatedRef.current = false;
    seekCorrectionRequestedRef.current = false;
    setCurrentPreviewTime(segment.startSeconds);
    previewPlayerRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'listening', id: 'dictation-preview-player' }),
      '*',
    );
    previewPlayerCommand('seekTo', [segment.startSeconds, true]);
    previewPlayerCommand('playVideo');
    previewPlayerCommand('getCurrentTime');
    setPreviewPlaying(true);
  };

  const reassertPreviewPlayback = () => {
    if (!previewPlaying) return;
    const segment = preview?.lesson.segments[activePreviewIndex];
    if (!segment) return;
    playSegmentAtIndex(activePreviewIndex);
  };

  useEffect(() => {
    const receiveTime = (event: MessageEvent) => {
      if (!event.origin.includes('youtube')) return;
      if (event.source !== previewPlayerRef.current?.contentWindow) return;
      try {
        const payload = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        const currentTime = payload?.info?.currentTime;
        if (typeof currentTime !== 'number') return;
        setCurrentPreviewTime(currentTime);
        if (!previewPlaying) return;
        if (!segmentLocatedRef.current) {
          const outsideStartWindow =
            currentTime < previewStartRef.current - 0.35 ||
            currentTime > previewStartRef.current + PREVIEW_START_CONFIRMATION_WINDOW_SECONDS;
          if (outsideStartWindow) {
            // YouTube can ignore the first seek while its iframe is starting.
            // Correct it once only; repeated unconditional seeks replay the
            // first syllable and make the audio stutter.
            if (seekCorrectionRequestedRef.current) return;
            seekCorrectionRequestedRef.current = true;
            previewPlayerCommand('seekTo', [previewStartRef.current, true]);
            previewPlayerCommand('playVideo');
            return;
          }
          segmentLocatedRef.current = true;
        }
        if (activeSegment && currentTime >= activeSegment.endSeconds - 0.05) {
          previewPlayerCommand('pauseVideo');
          setPreviewPlaying(false);
        }
      } catch {
        /* Ignore unrelated messages from the embedded player. */
      }
    };
    const pollTime = window.setInterval(() => {
      if (previewPlaying) previewPlayerCommand('getCurrentTime');
    }, 180);
    window.addEventListener('message', receiveTime);
    return () => {
      window.clearInterval(pollTime);
      window.removeEventListener('message', receiveTime);
    };
  }, [activeSegment, previewPlaying]);

  useEffect(() => () => { aiControllerRef.current?.abort(); annControllerRef.current?.abort(); trControllerRef.current?.abort(); controllerRef.current?.abort(); }, []);

  const requestPreview = async () => {
    setError('');
    setCanRetryAutomaticImport(true);
    // A running AI pass belongs to the previous video: its ids would match this lesson's segments.
    aiControllerRef.current?.abort();
    annControllerRef.current?.abort();
    trControllerRef.current?.abort();
    setAiBusy(false);
    setAnnBusy(false);
    setAnnMessage('');
    setTrBusy(false);
    setTrMessage('');
    setTrCues(null);
    setAiFixes(null);
    setAiUndo(new Map());
    setAiMessage('');
    setPreview(undefined);
    setLoading(true);
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const result = await requestYoutubeImport(url.trim(), controller.signal);
      // Drop YouTube cues such as [Music] / [Applause] so they never appear in the typing exercise.
      const cleaned = { ...result, lesson: sanitizeLessonText(result.lesson) };
      const sampledIndexes = randomPreviewIndexes(cleaned.lesson.segments.length);
      setPreview(cleaned);
      setPreviewIndexes(sampledIndexes);
      setActivePreviewIndex(sampledIndexes[0] ?? 0);
      setCurrentPreviewTime(cleaned.lesson.segments[sampledIndexes[0] ?? 0]?.startSeconds ?? 0);
      setShowAllSegments(false);
      setEditedSegmentIds(new Set());
      setFixedTextIds(new Set());
      setAiFixes(null);
      setAiMessage('');
    } catch (reason) {
      if (!controller.signal.aborted) setError(importErrorMessage(reason));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  const saveLesson = (lesson: DictationLesson, translation?: TranslationCue[] | null): boolean => {
    try {
      saveImportedLesson(lesson);
      // Saved after the lesson: saving a lesson whose text changed clears any older translation of the same id.
      if (translation?.length) {
        try {
          saveDictationTranslation({ lessonId: lesson.id, language: 'vi', sourceName: 'Dịch bằng AI', importedAt: Date.now(), cues: translation });
        } catch { /* The lesson itself is saved; a full storage only costs the translation. */ }
      }
      onSaved(lesson);
      return true;
    } catch {
      setCanRetryAutomaticImport(false);
      setError('Không thể lưu bài nghe lúc này.');
      return false;
    }
  };

  const saveManualLesson = () => {
    setError('');
    setCanRetryAutomaticImport(false);
    try {
      const id = youtubeId(manualUrl);
      if (!id) throw new Error('Hãy dán một URL YouTube hợp lệ.');
      saveLesson({
        id: `youtube-${Date.now()}`,
        source: 'youtube-import',
        title: manualTitle.trim() || 'Bài nghe tự thêm',
        level: 'Tự chọn',
        youtubeId: id,
        sourceUrl: manualUrl,
        segments: parseTimedTranscript(transcript, format),
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Không thể thêm bài nghe.');
    }
  };

  const selectPreviewSegment = (index: number) => {
    setActivePreviewIndex(index);
    setCurrentPreviewTime(preview?.lesson.segments[index]?.startSeconds ?? 0);
    playSegmentAtIndex(index);
  };

  const randomizePreview = () => {
    if (!preview) return;
    const sampledIndexes = randomPreviewIndexes(preview.lesson.segments.length);
    setPreviewIndexes(sampledIndexes);
    setShowAllSegments(false);
    selectPreviewSegment(sampledIndexes[0] ?? 0);
  };

  const updateActiveSegment = (field: 'startSeconds' | 'endSeconds', value: number) => {
    if (!preview || !activeSegment || !Number.isFinite(value)) return;
    const nextValue = Math.max(0, Math.min(preview.durationSeconds, Math.round(value * 1000) / 1000));
    setPreview(current => current && ({
      ...current,
      lesson: {
        ...current.lesson,
        segments: current.lesson.segments.map((segment, index) =>
          index === activePreviewIndex ? { ...segment, [field]: nextValue } : segment),
      },
    }));
    setEditedSegmentIds(ids => new Set(ids).add(activeSegment.id));
  };

  const runAiCorrection = async () => {
    if (!preview) return;
    const config = loadAiConfig();
    if (!isAiConfigured(config)) {
      setAiMessage('Chưa cấu hình AI. Vào Cài đặt → Trợ lí AI, bật AI và nhập API key (ví dụ OpenRouter).');
      return;
    }
    aiControllerRef.current?.abort();
    const controller = new AbortController();
    aiControllerRef.current = controller;
    setAiBusy(true);
    setAiFixes(null);
    setAiMessage('');
    setAiProgress([0, 0]);
    try {
      const fixes = await correctSubtitles(config, preview.lesson.segments, {
        title: preview.lesson.title,
        signal: controller.signal,
        onProgress: (done, total) => setAiProgress([done, total]),
      });
      setAiFixes(fixes);
      setAiSelected(new Set(fixes.filter(fix => !fix.cosmetic).map(fix => fix.id)));
      if (!fixes.length) setAiMessage('AI không tìm thấy lỗi nào cần sửa.');
    } catch (reason) {
      if (!controller.signal.aborted) setAiMessage(reason instanceof Error ? reason.message : 'Không thể sửa phụ đề bằng AI.');
    } finally {
      if (aiControllerRef.current === controller) setAiBusy(false);
    }
  };

  const cancelAiCorrection = () => {
    aiControllerRef.current?.abort();
    setAiBusy(false);
    setAiMessage('Đã dừng sửa bằng AI. Chưa có gì bị thay đổi.');
  };

  const applyAiFixes = () => {
    if (!preview || !aiFixes) return;
    const accepted = new Map(aiFixes.filter(fix => aiSelected.has(fix.id)).map(fix => [fix.id, fix.corrected]));
    setAiUndo(new Map(aiFixes.filter(fix => aiSelected.has(fix.id)).map(fix => [fix.id, fix.original])));
    setPreview(current => current && ({
      ...current,
      lesson: {
        ...current.lesson,
        segments: current.lesson.segments.map(segment => accepted.has(segment.id) ? { ...segment, text: accepted.get(segment.id)! } : segment),
      },
    }));
    // Glosses are keyed by the words of the old text, so those of corrected sentences would no longer match.
    const staleGlosses = [...accepted.keys()].filter(id => preview.lesson.glosses?.[id]);
    if (staleGlosses.length) {
      setPreview(current => {
        if (!current?.lesson.glosses) return current;
        const rest = Object.fromEntries(Object.entries(current.lesson.glosses).filter(([id]) => !accepted.has(id)));
        return { ...current, lesson: { ...current.lesson, glosses: Object.keys(rest).length ? rest : undefined } };
      });
    }
    setFixedTextIds(ids => new Set([...ids, ...accepted.keys()]));
    setAiFixes(null);
    setAiMessage(accepted.size
      ? `Đã áp dụng ${accepted.size} chỗ sửa. Nhớ bấm "Lưu vào thư viện".${staleGlosses.length ? ' Chú giải của các câu đã sửa bị xóa, hãy bấm "Chú giải lại" nếu cần.' : ''}`
      : '');
  };

  const runAnnotation = async () => {
    if (!preview) return;
    const config = loadAiConfig();
    if (!isAiConfigured(config)) {
      setAnnMessage('Chưa cấu hình AI. Vào Cài đặt → Trợ lí AI, bật AI và nhập API key (ví dụ OpenRouter).');
      return;
    }
    annControllerRef.current?.abort();
    const controller = new AbortController();
    annControllerRef.current = controller;
    setAnnBusy(true);
    setAnnMessage('');
    setAnnProgress([0, 0]);
    try {
      const glosses = await annotateLesson(config, preview.lesson.segments, {
        signal: controller.signal,
        // Words the library already explains in Vietnamese are skipped: they are cheaper and more trustworthy than AI.
        needsGloss: async (word) => !toGloss(await lookupDictationWord(word), word)?.vi,
        onProgress: (done, total) => setAnnProgress([done, total]),
      });
      const words = Object.values(glosses).reduce((sum, entry) => sum + Object.keys(entry).length, 0);
      setPreview(current => current && ({ ...current, lesson: { ...current.lesson, glosses } }));
      setAnnMessage(words ? `Đã chú giải ${words} từ theo ngữ cảnh. Nhớ bấm "Lưu vào thư viện".` : 'Mọi từ trong bài đã có nghĩa trong kho từ, không cần AI.');
    } catch (reason) {
      if (!controller.signal.aborted) setAnnMessage(reason instanceof Error ? reason.message : 'Không thể chú giải từ bằng AI.');
    } finally {
      if (annControllerRef.current === controller) setAnnBusy(false);
    }
  };

  const runTranslation = async (viaChatGpt = false) => {
    if (!preview) return;
    const config = loadAiConfig();
    if (!viaChatGpt && !isAiConfigured(config)) {
      setTrMessage('Chưa cấu hình AI. Vào Cài đặt → Trợ lí AI, bật AI và nhập API key (ví dụ OpenRouter).');
      return;
    }
    trControllerRef.current?.abort();
    const controller = new AbortController();
    trControllerRef.current = controller;
    setTrBusy(true);
    setTrMessage('');
    setTrProgress([0, 0]);
    try {
      const cues = await translateSegments(config, preview.lesson.segments, {
        title: preview.lesson.title,
        signal: controller.signal,
        onProgress: (done, total) => setTrProgress([done, total]),
        ...(viaChatGpt ? { chat: chatGptWebChat, batchSize: 40, timeoutMs: 900_000 } : {}),
      });
      setTrCues(cues);
      const missing = preview.lesson.segments.length - cues.length;
      setTrMessage(`Đã dịch ${cues.length}/${preview.lesson.segments.length} câu.${missing > 0 ? ' Câu thiếu sẽ không có bản dịch.' : ''} Nhớ bấm "Lưu vào thư viện".`);
    } catch (reason) {
      if (!controller.signal.aborted) setTrMessage(reason instanceof Error ? reason.message : 'Không thể dịch bằng AI.');
    } finally {
      if (trControllerRef.current === controller) setTrBusy(false);
    }
  };

  const cancelTranslation = () => {
    trControllerRef.current?.abort();
    setTrBusy(false);
    setTrMessage('Đã dừng dịch.');
  };

  const cancelAnnotation = () => {
    annControllerRef.current?.abort();
    setAnnBusy(false);
    setAnnMessage('Đã dừng chú giải từ.');
  };

  const undoAiFixes = () => {
    if (!aiUndo.size) return;
    setPreview(current => current && ({
      ...current,
      lesson: {
        ...current.lesson,
        segments: current.lesson.segments.map(segment => aiUndo.has(segment.id) ? { ...segment, text: aiUndo.get(segment.id)! } : segment),
      },
    }));
    setFixedTextIds(ids => { const next = new Set(ids); aiUndo.forEach((_, id) => next.delete(id)); return next; });
    setAiUndo(new Map());
    setAiMessage('Đã hoàn tác các chỗ sửa bằng AI.');
  };

  const playActiveSegment = () => {
    playSegmentAtIndex(activePreviewIndex);
  };

  const movePreviewSegment = (direction: -1 | 1) => {
    const nextPosition = activeVisiblePosition + direction;
    const nextIndex = visiblePreviewIndexes[nextPosition];
    if (nextIndex !== undefined) selectPreviewSegment(nextIndex);
  };

  const savePreviewLesson = () => {
    if (!preview) return;
    const validationError = timingError(preview.lesson, preview.durationSeconds);
    if (validationError) {
      setCanRetryAutomaticImport(false);
      setError(validationError);
      return;
    }
    saveLesson(preview.lesson, trCues);
  };

  return <article className="card import-lesson" aria-label="Nhập bài nghe YouTube">
    <div className="practice-head">
      <div><span className="eyebrow">VIDEO RIÊNG</span><h2>Thêm bài nghe từ YouTube</h2></div>
      <button className="icon-button" onClick={onClose} aria-label="Đóng nhập bài">×</button>
    </div>
    <p>Dán link YouTube để lấy phụ đề tiếng Anh và xem trước bài luyện trước khi lưu.</p>
    <div className="youtube-import-request">
      <label>URL YouTube<input value={url} onChange={event => setUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=..." /></label>
      <button className="solid-button" onClick={() => void requestPreview()} disabled={loading || !url.trim()}>{loading ? 'Đang lấy thông tin…' : 'Lấy thông tin video'}</button>
    </div>
    {preview && activeSegment && <section className="youtube-import-preview" aria-label="Xem trước bài nghe">
      <div className="youtube-import-preview-media">
        <iframe
          ref={previewPlayerRef}
          src={previewSource}
          title={`Preview segment ${activePreviewIndex + 1}`}
          allow="autoplay; encrypted-media; picture-in-picture"
          allowFullScreen
          onLoad={() => { if (previewPlaying) window.setTimeout(reassertPreviewPlayback, 250); }}
        />
      </div>
      <div className="youtube-import-preview-body">
        <div className="youtube-import-preview-head"><div><span className="pill pill-brand">{preview.caption.kind === 'manual' ? 'Phụ đề thủ công' : 'Phụ đề tự động'}</span><h3>{preview.lesson.title}</h3><p>{preview.lesson.speaker ?? 'Video YouTube'}</p></div><span>{durationLabel(preview.durationSeconds)}</span></div>
        <div className="youtube-import-preview-toolbar">
          <p className="youtube-import-count">{preview.lesson.segments.length} câu luyện · đang xem segment {activePreviewIndex + 1}</p>
          <div>
            {preview.lesson.segments.length > 5 ? <>
              <button className="quiet-button" onClick={randomizePreview} aria-label="Preview ngẫu nhiên lại">↻ Preview ngẫu nhiên lại</button>
              <button className="quiet-button" onClick={() => setShowAllSegments(value => !value)}>{showAllSegments ? 'Thu gọn 5 segment' : 'Xem tất cả segment'}</button>
            </> : <span className="all-segments-note">Đang hiển thị toàn bộ segment</span>}
          </div>
        </div>
        <section className="ai-subtitle-fix" aria-label="Sửa phụ đề bằng AI">
          <div className="ai-subtitle-fix-head">
            <div><strong>Sửa lỗi phụ đề bằng AI</strong><small>Chỉ sửa chữ, không đổi timestamp. Bạn duyệt từng chỗ trước khi áp dụng. Phụ đề được gửi lên dịch vụ AI đã cấu hình.</small></div>
            {aiBusy
              ? <button className="quiet-button" onClick={cancelAiCorrection}>{aiProgress[1] ? `Đang sửa lô ${Math.min(aiProgress[0] + 1, aiProgress[1])}/${aiProgress[1]}… Dừng` : 'Đang gửi… Dừng'}</button>
              : <button className="outline-button" onClick={() => void runAiCorrection()}>✦ {aiFixes || aiMessage ? 'Chạy lại' : 'Sửa bằng AI'}</button>}
          </div>
          <div className="ai-subtitle-fix-head">
            <div><strong>Chú giải từ bằng AI</strong><small>Từ loại và nghĩa tiếng Việt theo ngữ cảnh, hiện trong thẻ đáp án. Gửi các câu chứa từ kho chưa có nghĩa lên dịch vụ AI đã cấu hình (ví dụ OpenRouter).</small></div>
            {annBusy
              ? <button className="quiet-button" onClick={cancelAnnotation}>{annProgress[1] ? `Đang chú giải lô ${Math.min(annProgress[0] + 1, annProgress[1])}/${annProgress[1]}… Dừng` : 'Đang gửi… Dừng'}</button>
              : <button className="outline-button" onClick={() => void runAnnotation()}>✦ {preview.lesson.glosses ? 'Chú giải lại' : 'Chú giải từ'}</button>}
          </div>
          {annMessage && <p className="ai-subtitle-note" role="status">{annMessage}</p>}
          <div className="ai-subtitle-fix-head">
            <div><strong>Dịch cả câu sang tiếng Việt</strong><small>Hiện bản dịch trong thẻ đáp án. Toàn bộ phụ đề được gửi lên dịch vụ AI đã cấu hình.</small></div>
            {trBusy
              ? <button className="quiet-button" onClick={cancelTranslation}>Dừng dịch</button>
              : <>
                <button className="outline-button" onClick={() => void runTranslation()}>✦ {trCues ? 'Dịch lại' : 'Dịch bằng AI'}</button>
                <button className="outline-button" title="Tự dán prompt vào ChatGPT web (Chrome đã đăng nhập) và lấy kết quả. Chỉ chạy với npm run dev." onClick={() => void runTranslation(true)}>Dịch bằng ChatGPT web</button>
              </>}
          </div>
          {trBusy && <TranslationProgress done={trProgress[0]} total={trProgress[1]} />}
          {trMessage && <p className="ai-subtitle-note" role="status">{trMessage}</p>}
          {aiMessage && <p className="ai-subtitle-note" role="status">{aiMessage}{aiUndo.size > 0 && !aiFixes && <button className="text-button" onClick={undoAiFixes}>Hoàn tác</button>}</p>}
          {aiFixes && aiFixes.length > 0 && <>
            <ul className="ai-fix-list">
              {aiFixes.map(fix => <li key={fix.id}>
                <label>
                  <input type="checkbox" checked={aiSelected.has(fix.id)} onChange={event => setAiSelected(ids => { const next = new Set(ids); if (event.target.checked) next.add(fix.id); else next.delete(fix.id); return next; })} />
                  <span className="ai-fix-diff">
                    {wordDiff(fix.original, fix.corrected).map((token, tokenIndex) => token.kind === 'same'
                      ? <span key={tokenIndex}>{token.text} </span>
                      : token.kind === 'del' ? <del key={tokenIndex}>{token.text} </del> : <ins key={tokenIndex}>{token.text} </ins>)}
                    {fix.cosmetic && <em className="ai-fix-tag">chỉ viết hoa / dấu câu</em>}
                  </span>
                </label>
              </li>)}
            </ul>
            <div className="ai-fix-actions">
              <button className="quiet-button" onClick={() => setAiSelected(aiSelected.size === aiFixes.length ? new Set() : new Set(aiFixes.map(fix => fix.id)))}>{aiSelected.size === aiFixes.length ? 'Bỏ chọn hết' : 'Chọn hết'}</button>
              <button className="quiet-button" onClick={() => setAiFixes(null)}>Bỏ qua</button>
              <button className="solid-button" onClick={applyAiFixes} disabled={!aiSelected.size}>Áp dụng {aiSelected.size} chỗ sửa</button>
            </div>
          </>}
        </section>
        <ol className={`youtube-import-segments${showAllSegments ? ' show-all' : ''}`}>
          {visiblePreviewIndexes.map(index => {
            const segment = preview.lesson.segments[index];
            return <li key={segment.id} className={index === activePreviewIndex ? 'active' : ''}>
              <button onClick={() => selectPreviewSegment(index)} aria-label={`Xem segment ${index + 1}`}>
                <span>{timeRange(segment.startSeconds, segment.endSeconds)}</span>
                <strong>{segment.text}</strong>
                {editedSegmentIds.has(segment.id) && <em>Đã chỉnh</em>}
                {fixedTextIds.has(segment.id) && <em>Đã sửa chữ</em>}
              </button>
            </li>;
          })}
        </ol>
        <div className="segment-timing-editor" aria-label={`Chỉnh thời gian segment ${activePreviewIndex + 1}`}>
          <div className="segment-timing-editor-head">
            <div><span className="eyebrow">SEGMENT {activePreviewIndex + 1}</span><strong>{activeSegment.text}</strong></div>
            <div className="segment-preview-navigation">
              <button className="quiet-button" onClick={() => movePreviewSegment(-1)} disabled={activeVisiblePosition <= 0} aria-label="Segment trước">←</button>
              <button className="outline-button" onClick={playActiveSegment} aria-label={`Phát segment ${activePreviewIndex + 1}`}>▶ Phát đoạn này</button>
              <button className="quiet-button" onClick={() => movePreviewSegment(1)} disabled={activeVisiblePosition < 0 || activeVisiblePosition >= visiblePreviewIndexes.length - 1} aria-label="Segment sau">→</button>
            </div>
          </div>
          <div className="segment-boundary-grid">
            <div className="segment-boundary-card">
              <label><span>Bắt đầu <small>{preciseTimeLabel(activeSegment.startSeconds)}</small></span><input aria-label={`Bắt đầu segment ${activePreviewIndex + 1}`} type="number" min="0" max={preview.durationSeconds} step="0.1" value={activeSegment.startSeconds} onChange={event => updateActiveSegment('startSeconds', Number(event.target.value))} /></label>
              <div className="segment-time-actions"><button onClick={() => updateActiveSegment('startSeconds', activeSegment.startSeconds - .5)}>−0,5s</button><button onClick={() => updateActiveSegment('startSeconds', activeSegment.startSeconds - .1)}>−0,1s</button><button onClick={() => updateActiveSegment('startSeconds', activeSegment.startSeconds + .1)}>+0,1s</button><button onClick={() => updateActiveSegment('startSeconds', activeSegment.startSeconds + .5)}>+0,5s</button></div>
              <button className="quiet-button segment-set-time" onClick={() => updateActiveSegment('startSeconds', currentPreviewTime)}>Đặt đầu tại {durationLabel(currentPreviewTime)}</button>
            </div>
            <div className="segment-boundary-card">
              <label><span>Kết thúc <small>{preciseTimeLabel(activeSegment.endSeconds)}</small></span><input aria-label={`Kết thúc segment ${activePreviewIndex + 1}`} type="number" min="0" max={preview.durationSeconds} step="0.1" value={activeSegment.endSeconds} onChange={event => updateActiveSegment('endSeconds', Number(event.target.value))} /></label>
              <div className="segment-time-actions"><button onClick={() => updateActiveSegment('endSeconds', activeSegment.endSeconds - .5)}>−0,5s</button><button onClick={() => updateActiveSegment('endSeconds', activeSegment.endSeconds - .1)}>−0,1s</button><button onClick={() => updateActiveSegment('endSeconds', activeSegment.endSeconds + .1)}>+0,1s</button><button onClick={() => updateActiveSegment('endSeconds', activeSegment.endSeconds + .5)}>+0,5s</button></div>
              <button className="quiet-button segment-set-time" onClick={() => updateActiveSegment('endSeconds', currentPreviewTime)}>Đặt cuối tại {durationLabel(currentPreviewTime)}</button>
            </div>
          </div>
        </div>
        <div className="youtube-import-save-row"><span>{[editedSegmentIds.size ? `${editedSegmentIds.size} segment đã chỉnh giờ` : '', fixedTextIds.size ? `${fixedTextIds.size} câu đã sửa chữ` : ''].filter(Boolean).join(' · ') || 'Chưa thay đổi gì'}</span><button className="solid-button" onClick={savePreviewLesson}>Lưu vào thư viện</button></div>
      </div>
    </section>}
    <button className="quiet-button import-manual-toggle" onClick={() => setManualOpen(value => !value)} aria-expanded={manualOpen}>Nhập transcript thủ công</button>
    {manualOpen && <section className="import-manual-fields" aria-label="Nhập transcript thủ công">
      <label>Tên bài<input value={manualTitle} onChange={event => setManualTitle(event.target.value)} placeholder="Ví dụ: TED talk — introduction" /></label>
      <label>URL video YouTube<input value={manualUrl} onChange={event => setManualUrl(event.target.value)} placeholder="https://www.youtube.com/watch?v=..." /></label>
      <label>Định dạng<select value={format} onChange={event => setFormat(event.target.value as TranscriptFormat)}><option value="srt">SRT</option><option value="vtt">WebVTT</option><option value="timestamped">[mm:ss - mm:ss]</option></select></label>
      <label>Transcript<textarea value={transcript} onChange={event => setTranscript(event.target.value)} placeholder={format === 'timestamped' ? '[00:01 - 00:04] Welcome to TED.' : '1\n00:00:01,000 --> 00:00:04,000\nWelcome to TED.'} /></label>
      <button className="solid-button" onClick={saveManualLesson}>Lưu bài nghe</button>
    </section>}
    {error && <div className="result" role="alert">{error}{canRetryAutomaticImport && <button className="text-button" onClick={() => void requestPreview()}>Thử lại</button>}</div>}
  </article>;
}
