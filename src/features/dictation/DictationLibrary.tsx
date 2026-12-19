import { useEffect, useState } from 'react';
import { type DictationLesson } from '../../domain/dictation';
import { deleteImportedLesson, listImportedLessons, loadCuratedLessons, loadDictationProgress } from './dictationRepository';
import { DictationImportPanel } from './DictationImportPanel';

const sourceLabel = (source: DictationLesson['source']) => {
  if (source === 'ted') return 'TED';
  if (source === 'bbc') return 'BBC';
  if (source === 'youtube') return 'YOUTUBE';
  return 'CỦA BẠN';
};

const levelRank = (level: string) => ({ A2: 0, B1: 1, 'Tự chọn': 2 })[level] ?? 99;

export function DictationLibrary({ start }: { start: (lesson: DictationLesson) => void }) {
  const [lessons, setLessons] = useState<DictationLesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [importOpen, setImportOpen] = useState(false);

  const refresh = async () => {
    setLoading(true);
    try { setLessons([...(await loadCuratedLessons()), ...listImportedLessons()]); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Không thể tải bài nghe.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); }, []);

  const levels = [...new Set(lessons.map(lesson => lesson.level))]
    .sort((left, right) => levelRank(left) - levelRank(right));

  return <section className="listening-library">
    <div className="listening-hero"><div><span className="eyebrow">DICTATION</span><h2>Luyện từng đoạn, nghe thật kỹ</h2><p>Mỗi câu ngắn được phát tuần tự. Hoàn thành câu hiện tại để sang câu tiếp theo.</p></div><button className="solid-button" onClick={() => setImportOpen(value => !value)}>{importOpen ? 'Đóng nhập bài' : '+ Thêm video của bạn'}</button></div>
    {importOpen && <DictationImportPanel onClose={() => setImportOpen(false)} onSaved={lesson => {
      setLessons(items => [...items.filter(item => item.id !== lesson.id), lesson]);
      setImportOpen(false);
    }} />}
    {error && <div className="result" role="alert">{error}</div>}
    <div className="listening-section-head"><div><span className="eyebrow">THƯ VIỆN</span><h2>Bài nghe theo cấp độ</h2></div><span>{loading ? 'Đang tải…' : `${lessons.length} bài`}</span></div>
    <div className="lesson-groups">
      {levels.map(level => {
        const levelLessons = lessons.filter(lesson => lesson.level === level);
        return <section className="lesson-level" key={level} aria-labelledby={`dictation-level-${level}`}>
          <div className="lesson-level-head">
            <h3 id={`dictation-level-${level}`}>{level}</h3>
            <span>{levelLessons.length} video · {levelLessons.reduce((total, lesson) => total + lesson.segments.length, 0)} câu</span>
          </div>
          <div className="lesson-grid">{levelLessons.map(lesson => <article className="lesson-card" key={lesson.id}><div className="lesson-thumb"><img src={`https://i.ytimg.com/vi/${lesson.youtubeId}/hqdefault.jpg`} alt="" /><span>{sourceLabel(lesson.source)}</span></div><div className="lesson-card-body"><span className="pill pill-brand">{lesson.level} · {lesson.segments.length} câu</span><h3>{lesson.title}</h3><p>{lesson.speaker ?? 'Video YouTube tự thêm'}</p>{(() => { const done = loadDictationProgress(lesson)?.completed ?? 0; return done > 0 ? <small className="lesson-progress">Đã xong {done} / {lesson.segments.length} câu</small> : null; })()}<div><button className="solid-button" onClick={() => start(lesson)}>{(loadDictationProgress(lesson)?.completed ?? 0) > 0 ? 'Học tiếp →' : 'Bắt đầu →'}</button>{lesson.source === 'youtube-import' && <button className="text-button" onClick={() => { deleteImportedLesson(lesson.id); setLessons(items => items.filter(item => item.id !== lesson.id)); }}>Xóa</button>}</div></div></article>)}</div>
        </section>;
      })}
    </div>
  </section>;
}
