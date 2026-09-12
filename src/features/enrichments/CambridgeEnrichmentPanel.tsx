import { useMemo, useState } from 'react';
import { type Word } from '../../repositories/db';
import {
  buildCambridgePrompt,
  DEFAULT_BATCH_SIZE,
  filterPendingWords,
  importCambridgeRecords,
  isMissingContent,
  MAX_BATCH_SIZE,
  parseCambridgeImport,
} from '../../domain/cambridgeEnrichment';
import { cambridgeUrl } from './cambridgeProvider';
import { saveCambridgeEnrichment } from './cambridgeRepository';

type Report = {
  ok: boolean;
  imported?: number;
  notFound?: number;
  skippedInvalid?: Array<{ id: string; reason: string }>;
  message?: string;
};

type Props = {
  candidates: Word[];
  allWords: Word[];
  onRefresh: () => Promise<void>;
};

export function CambridgeEnrichmentPanel({ candidates, allWords, onRefresh }: Props) {
  const [batchSize, setBatchSize] = useState(DEFAULT_BATCH_SIZE);
  const [prompt, setPrompt] = useState('');
  const [json, setJson] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const pendingCount = useMemo(() => candidates.filter(isMissingContent).length, [candidates]);

  const generate = () => {
    const batch = filterPendingWords(candidates, batchSize);
    const inputs = batch.map(word => ({
      id: word.id,
      lemma: word.lemma,
      pos: word.pos,
      cefr: word.cefr,
      cambridgeUrl: cambridgeUrl(word.lemma),
    }));
    setPrompt(buildCambridgePrompt(inputs));
    setReport(null);
  };

  const copyPrompt = async () => {
    if (!prompt) return;
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard unavailable');
      }
      await navigator.clipboard.writeText(prompt);
      setReport({ ok: true, message: 'Đã sao chép prompt vào clipboard.' });
    } catch {
      setReport({ ok: false, message: 'Không thể truy cập clipboard; hãy tự bôi đen và copy.' });
    }
  };

  const downloadPrompt = () => {
    if (!prompt) return;
    const blob = new Blob([prompt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'cambridge-prompt.txt';
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const runImport = async () => {
    setBusy(true);
    setReport(null);
    try {
      const records = parseCambridgeImport(json);
      const existing = new Map(allWords.map(word => [word.id, word]));
      const result = importCambridgeRecords(records, existing);
      if (result.updated.length) await saveCambridgeEnrichment(result.updated);
      setReport({
        ok: true,
        imported: result.imported,
        notFound: result.notFound,
        skippedInvalid: result.skippedInvalid,
      });
      if (result.updated.length) await onRefresh();
      setJson('');
      setPrompt('');
    } catch (reason) {
      setReport({ ok: false, message: reason instanceof Error ? reason.message : 'Có lỗi xảy ra.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="enrichment-panel card">
      <header className="enrichment-head">
        <div>
          <span className="eyebrow">BỔ SUNG NỘI DUNG</span>
          <h2>Bổ sung nghĩa Cambridge</h2>
        </div>
      </header>
      <p>
        Quét danh sách từ trong bộ lọc hiện tại: <b>{pendingCount.toLocaleString('vi-VN')}</b> từ còn
        thiếu nghĩa Việt hoặc ví dụ. Tạo prompt, chạy ở chatbot ngoài (ChatGPT/Claude), rồi dán JSON
        kết quả về để app ghi đè nghĩa + ví dụ.
      </p>
      <div className="enrichment-row">
        <label className="ai-field">
          <span>Số từ mỗi batch</span>
          <input
            type="number"
            min={1}
            max={MAX_BATCH_SIZE}
            value={batchSize}
            onChange={(event) =>
              setBatchSize(Math.min(MAX_BATCH_SIZE, Math.max(1, Math.floor(Number(event.target.value) || DEFAULT_BATCH_SIZE))))
            }
          />
        </label>
        <div className="ai-actions">
          <button className="solid-button" onClick={generate} disabled={!pendingCount}>
            Tạo prompt
          </button>
        </div>
      </div>
      {prompt && (
        <>
          <label className="ai-field">
            <span>Prompt</span>
            <textarea
              className="enrichment-textarea"
              aria-label="Prompt"
              readOnly
              value={prompt}
              rows={12}
              spellCheck={false}
            />
          </label>
          <div className="ai-actions">
            <button className="outline-button" onClick={() => void copyPrompt()}>Copy prompt</button>
            <button className="outline-button" onClick={downloadPrompt}>Tải .txt</button>
          </div>
        </>
      )}
      <label className="ai-field">
        <span>JSON kết quả</span>
        <textarea
          className="enrichment-textarea"
          aria-label="JSON kết quả"
          value={json}
          onChange={(event) => setJson(event.target.value)}
          rows={8}
          spellCheck={false}
        />
      </label>
      <div className="ai-actions">
        <button className="solid-button" onClick={() => void runImport()} disabled={busy || !json.trim()}>
          {busy ? 'Đang import…' : 'Import'}
        </button>
      </div>
      {report && (
        <div className={`enrichment-report ${report.ok ? 'is-ok' : 'is-error'}`}>
          {report.ok && report.imported !== undefined && (
            <p>
              Đã import <b>{report.imported}</b> từ · {report.notFound ?? 0} từ không tra được
              {report.skippedInvalid?.length ? ` · ${report.skippedInvalid.length} từ bị bỏ qua` : ''}.
            </p>
          )}
          {report.ok && report.skippedInvalid && report.skippedInvalid.length > 0 && (
            <ul>
              {report.skippedInvalid.slice(0, 5).map(item => (
                <li key={item.id}>{item.id}: {item.reason}</li>
              ))}
            </ul>
          )}
          {report.ok && report.imported === undefined && report.message && <p>{report.message}</p>}
          {!report.ok && <p>{report.message}</p>}
        </div>
      )}
    </section>
  );
}