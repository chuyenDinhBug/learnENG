import { useEffect, useMemo, useRef, useState } from 'react';
import {
  collectReadingSentences,
  filterReadingSentences,
  pickRandomIndex,
  type ReadingLevelFilter,
} from '../../domain/readingSentences';
import {
  evaluateSpeakingAttempt,
  extractRecognitionTranscript,
  getSpeechRecognitionConstructor,
  type SpeechRecognitionLike,
} from '../../domain/speakingEvaluation';
import type { Word } from '../../repositories/db';

const LEVELS: ReadingLevelFilter[] = ['All', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const SPEEDS = [0.75, 1, 1.25] as const;

type SpeakingMode = 'shadowing' | 'vi-to-en';
type Accent = 'en-US' | 'en-GB';

type Props = {
  words: Word[];
  onOpenWord: (word: Word) => void;
};

function friendlyError(code: string): string {
  if (code === 'not-allowed' || code === 'service-not-allowed') {
    return 'Trình duyệt chưa được cấp quyền microphone. Hãy cho phép truy cập mic rồi thử lại.';
  }
  if (code === 'no-speech') {
    return 'Chưa nghe thấy giọng nói. Hãy thử nói gần microphone hơn.';
  }
  if (code === 'audio-capture') {
    return 'Không tìm thấy microphone khả dụng trên thiết bị này.';
  }
  if (code === 'network') {
    return 'Dịch vụ nhận diện giọng nói cần kết nối mạng. Bạn vẫn có thể ghi âm để tự nghe lại.';
  }
  return 'Không thể nhận diện giọng nói lúc này. Bạn vẫn có thể ghi âm để tự nghe lại.';
}

export function SpeakingPractice({ words, onOpenWord }: Props) {
  const [mode, setMode] = useState<SpeakingMode>('shadowing');
  const [level, setLevel] = useState<ReadingLevelFilter>('All');
  const [accent, setAccent] = useState<Accent>('en-US');
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [index, setIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioUrlRef = useRef<string | null>(null);
  const transcriptRef = useRef('');

  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionConstructor()), []);

  const allSentences = useMemo(() => collectReadingSentences(words), [words]);
  const sentences = useMemo(() => filterReadingSentences(allSentences, level), [allSentences, level]);
  const wordById = useMemo(() => new Map(words.map((word) => [word.id, word])), [words]);

  const safeIndex = sentences.length ? index % sentences.length : 0;
  const current = sentences[safeIndex];
  const linkedWord = current ? wordById.get(current.wordId) : undefined;

  const isAnswerVisible = mode === 'shadowing' || showAnswer || checked;
  const evaluation = useMemo(
    () => (current && checked && transcript.trim() ? evaluateSpeakingAttempt(transcript, current.en) : null),
    [checked, current, transcript],
  );

  const revokeAudio = () => {
    if (audioUrlRef.current) {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(audioUrlRef.current);
      }
      audioUrlRef.current = null;
    }
    setAudioUrl(null);
  };

  const stopStream = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  const stopActiveCapture = (evaluateAfter: boolean) => {
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        /* Recognition may already have stopped. */
      }
    }

    const recorder = recorderRef.current;
    recorderRef.current = null;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        /* Recorder may already have stopped. */
      }
    } else {
      stopStream();
    }

    setIsRecording(false);
    if (evaluateAfter && transcriptRef.current.trim()) {
      setChecked(true);
    }
  };

  useEffect(() => {
    return () => {
      stopActiveCapture(false);
      revokeAudio();
    };
  }, []);

  const resetAttempt = () => {
    stopActiveCapture(false);
    revokeAudio();
    transcriptRef.current = '';
    setTranscript('');
    setError('');
    setChecked(false);
    setShowAnswer(false);
  };

  const moveTo = (nextIndex: number) => {
    resetAttempt();
    setIndex(nextIndex);
  };

  const changeLevel = (nextLevel: ReadingLevelFilter) => {
    resetAttempt();
    setLevel(nextLevel);
    setIndex(0);
  };

  const changeMode = (nextMode: SpeakingMode) => {
    setMode(nextMode);
    setShowAnswer(false);
  };

  const handleNext = () => {
    if (sentences.length <= 1) return;
    moveTo((safeIndex + 1) % sentences.length);
  };

  const handlePrev = () => {
    if (sentences.length <= 1) return;
    moveTo((safeIndex - 1 + sentences.length) % sentences.length);
  };

  const handleRandom = () => {
    if (sentences.length <= 1) return;
    moveTo(pickRandomIndex(sentences.length, safeIndex));
  };

  const speakSample = (lang: Accent = accent) => {
    if (!current || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(current.en);
    utterance.lang = lang;
    utterance.rate = speed;
    window.speechSynthesis.speak(utterance);
  };

  const startRecording = async () => {
    if (!current || isRecording) return;
    resetAttempt();

    const RecognitionCtor = getSpeechRecognitionConstructor();
    let startedAny = false;

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        chunksRef.current = [];
        const recorder = new MediaRecorder(stream);
        recorderRef.current = recorder;
        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
        };
        recorder.onstop = () => {
          if (chunksRef.current.length > 0 && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
            const nextUrl = URL.createObjectURL(blob);
            revokeAudio();
            audioUrlRef.current = nextUrl;
            setAudioUrl(nextUrl);
          }
          chunksRef.current = [];
          stopStream();
        };
        recorder.start();
        startedAny = true;
      } catch (err) {
        stopStream();
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setError(friendlyError('not-allowed'));
          return;
        }
        if (name === 'NotFoundError') {
          setError(friendlyError('audio-capture'));
          return;
        }
        if (!RecognitionCtor) {
          setError('Không thể bắt đầu ghi âm trên trình duyệt này.');
          return;
        }
      }
    }

    if (RecognitionCtor) {
      try {
        const recognition = new RecognitionCtor();
        recognition.lang = accent;
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.onresult = (event) => {
          const text = extractRecognitionTranscript(event);
          transcriptRef.current = text;
          setTranscript(text);
        };
        recognition.onerror = (event) => {
          setError(friendlyError(event.error));
        };
        recognition.onend = () => {
          if (recognitionRef.current === recognition) {
            recognitionRef.current = null;
            if (recorderRef.current && recorderRef.current.state !== 'inactive') {
              try {
                recorderRef.current.stop();
              } catch {
                stopStream();
              }
              recorderRef.current = null;
            }
            setIsRecording(false);
            if (transcriptRef.current.trim()) {
              setChecked(true);
            }
          }
        };
        recognitionRef.current = recognition;
        recognition.start();
        startedAny = true;
      } catch {
        recognitionRef.current = null;
        if (!startedAny) {
          setError('Không thể khởi động nhận diện giọng nói.');
        }
      }
    }

    if (!startedAny) {
      setError('Trình duyệt này chưa hỗ trợ ghi âm hoặc nhận diện giọng nói. Hãy dùng Chrome hoặc Edge.');
      return;
    }

    setIsRecording(true);
  };

  const accuracyTone = evaluation
    ? evaluation.accuracy >= 85
      ? 'is-good'
      : evaluation.accuracy >= 50
        ? 'is-mid'
        : 'is-low'
    : '';

  return (
    <section className="speaking-page">
      <article className="card speaking-card">
        <header className="speaking-head">
          <div className="speaking-mode-switch" role="group" aria-label="Chế độ luyện nói">
            <button
              type="button"
              className={mode === 'shadowing' ? 'active' : ''}
              onClick={() => changeMode('shadowing')}
            >
              Đọc theo (Shadowing)
            </button>
            <button
              type="button"
              className={mode === 'vi-to-en' ? 'active' : ''}
              onClick={() => changeMode('vi-to-en')}
            >
              Nói từ câu tiếng Việt
            </button>
          </div>
          <div className="reading-level-filters" role="group" aria-label="Lọc cấp độ câu luyện nói">
            {LEVELS.map((item) => (
              <button
                key={item}
                type="button"
                className={level === item ? 'active' : ''}
                onClick={() => changeLevel(item)}
              >
                {item === 'All' ? 'Tất cả' : item}
              </button>
            ))}
          </div>
        </header>

        {!current ? (
          <div className="reading-empty">
            <p>Chưa có câu phù hợp với bộ lọc cấp độ này.</p>
          </div>
        ) : (
          <>
            <div className="reading-meta-row">
              <span className="pill pill-brand">{current.cefr}</span>
              <span className="reading-counter">
                Câu {safeIndex + 1} / {sentences.length.toLocaleString('vi-VN')}
              </span>
              {linkedWord && (
                <button
                  type="button"
                  className="reading-word-chip"
                  onClick={() => onOpenWord(linkedWord)}
                  title="Xem thẻ từ vựng (không ảnh hưởng lịch ôn)"
                >
                  Từ gợi ý: <b>{current.lemma}</b>
                </button>
              )}
            </div>

            <div className="speaking-prompt">
              {isAnswerVisible ? (
                <>
                  <span className="eyebrow">CÂU TIẾNG ANH</span>
                  <p className="speaking-en-text">{current.en}</p>
                  <p className="speaking-vi-hint">{current.vi}</p>
                </>
              ) : (
                <>
                  <span className="eyebrow">HÃY NÓI CÂU NÀY BẰNG TIẾNG ANH</span>
                  <p className="reading-vi-text">{current.vi}</p>
                </>
              )}

              <div className="speaking-sample-bar">
                <div className="speaking-accent-group" role="group" aria-label="Giọng đọc">
                  <button
                    type="button"
                    className={accent === 'en-US' ? 'active' : ''}
                    onClick={() => setAccent('en-US')}
                  >
                    US
                  </button>
                  <button
                    type="button"
                    className={accent === 'en-GB' ? 'active' : ''}
                    onClick={() => setAccent('en-GB')}
                  >
                    UK
                  </button>
                </div>

                <div className="speed-control" role="group" aria-label="Tốc độ đọc mẫu">
                  {SPEEDS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={speed === value ? 'active' : ''}
                      onClick={() => setSpeed(value)}
                    >
                      {value}×
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className="outline-button"
                  onClick={() => speakSample()}
                  aria-label="Nghe câu mẫu"
                >
                  🔊 Nghe mẫu
                </button>

                {mode === 'vi-to-en' && !checked && (
                  <button
                    type="button"
                    className="outline-button"
                    onClick={() => setShowAnswer((value) => !value)}
                  >
                    {showAnswer ? 'Ẩn câu mẫu' : 'Hiện câu mẫu'}
                  </button>
                )}
              </div>
            </div>

            {!speechSupported && (
              <div className="speaking-notice" role="status">
                Trình duyệt hiện tại không hỗ trợ nhận diện giọng nói tự động (khuyên dùng Chrome hoặc Edge). Bạn vẫn có thể ghi âm và tự nghe lại.
              </div>
            )}

            <div className="speaking-record-row">
              {!isRecording ? (
                <button type="button" className="solid-button speaking-mic-btn" onClick={() => void startRecording()}>
                  🎙 Bắt đầu nói
                </button>
              ) : (
                <button
                  type="button"
                  className="solid-button speaking-mic-btn is-recording"
                  onClick={() => stopActiveCapture(true)}
                >
                  <span className="speaking-dot" aria-hidden="true" /> Dừng &amp; Chấm điểm
                </button>
              )}

              {(audioUrl || transcript || checked) && !isRecording && (
                <button type="button" className="outline-button" onClick={resetAttempt}>
                  Làm lại câu này
                </button>
              )}
            </div>

            {error && (
              <div className="speaking-error" role="alert">
                {error}
              </div>
            )}

            {(isRecording || transcript || audioUrl) && (
              <div className="speaking-result" role="region" aria-label="Kết quả luyện nói">
                {audioUrl && (
                  <div className="speaking-playback">
                    <span className="eyebrow">BẢN GHI ÂM CỦA BẠN</span>
                    <audio controls src={audioUrl} />
                  </div>
                )}

                {(isRecording || transcript) && (
                  <div className="speaking-transcript">
                    <span className="eyebrow">
                      {isRecording ? 'ĐANG NGHE…' : 'CÂU BẠN ĐÃ NÓI'}
                    </span>
                    <p>{transcript || 'Hãy nói to, rõ ràng câu tiếng Anh…'}</p>
                  </div>
                )}

                {evaluation && (
                  <div className="speaking-eval">
                    <div className="speaking-eval-head">
                      <span className="eyebrow">SO SÁNH TỪNG TỪ</span>
                      <span className={`speaking-score ${accuracyTone}`}>
                        {evaluation.accuracy}% · {evaluation.correctCount}/{evaluation.expectedCount} từ khớp
                      </span>
                    </div>
                    <div className="speaking-diff-line">
                      {evaluation.cells.map((cell, cellIndex) => (
                        <span
                          key={`${cell.kind}-${cell.value}-${cellIndex}`}
                          className={`speaking-word is-${cell.kind}`}
                          title={cell.typed ? `Bạn nói: ${cell.typed}` : undefined}
                        >
                          {cell.kind === 'correction' && cell.typed && (
                            <del>{cell.typed}</del>
                          )}
                          <span>{cell.value}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="reading-controls">
              <div className="reading-nav-group">
                <button type="button" className="outline-button" disabled={sentences.length <= 1} onClick={handlePrev}>
                  ← Câu trước
                </button>
                <button type="button" className="outline-button" disabled={sentences.length <= 1} onClick={handleRandom}>
                  Đổi câu ngẫu nhiên
                </button>
                <button type="button" className="outline-button" disabled={sentences.length <= 1} onClick={handleNext}>
                  Câu tiếp →
                </button>
              </div>
            </div>
          </>
        )}
      </article>
    </section>
  );
}
