import { useState, type ChangeEvent } from 'react';
import { type Word } from '../../repositories/db';
import { importCambridgeRecords, isMissingContent, parseCambridgeImport } from '../../domain/cambridgeEnrichment';
import { buildGd2Prompt, type Gd2CambridgeRecord } from '../../domain/cambridgeGd2Prompt';
import { saveCambridgeEnrichment } from './cambridgeRepository';

type Report = {
  ok: boolean;
  imported?: number;
  notFound?: number;
  skippedInvalid?: Array<{ id: string; reason: string }>;
  message?: string;
};

type Props = {
  allWords: Word[];
  onRefresh: () => Promise<void>;
};

export function CambridgeEnrichmentPanel({ allWords, onRefresh }: Props) {
  const [batchSize, setBatchSize] = useState('');
  const [prompt, setPrompt] = useState('');
  const [json, setJson] = useState('');
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const batchPromptOptions = batchSize.trim()
    ? { limit: Math.max(1, Math.floor(Number(batchSize))) }
    : {};

  const generate = async () => {
    setBusy(true);
    setReport(null);
    try {
      const response = await fetch('/data/learning-content.json');
      if (!response.ok) throw new Error('Không đọc được dữ liệu crawl Cambridge.');
      const records = (await response.json()) as Gd2CambridgeRecord[];
      const wordById = new Map(allWords.map(word => [word.id, word]));
      const pending = records.filter(record => {
        const word = wordById.get(record.id);
        return Boolean(word && isMissingContent(word));
      });
      if (pending.length === 0) {
        setPrompt('');
        setReport({ ok: true, message: 'Tất cả từ đã dịch đầy đủ cả nghĩa lẫn ví dụ — không cần tạo prompt.' });
        return;
      }
      setReport({ ok: true, message: `Đã tạo prompt cho ${pending.length} từ (loại ${records.length - pending.length} từ đã dịch đầy đủ).` });
      setPrompt(buildGd2Prompt(pending, batchPromptOptions));
    } catch (reason) {
      setReport({ ok: false, message: reason instanceof Error ? reason.message : 'Có lỗi xảy ra.' });
    } finally {
      setBusy(false);
    }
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

  const applyImport = async (source: string) => {
    setBusy(true);
    setReport(null);
    try {
      const records = parseCambridgeImport(source);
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

  const runImport = () => void applyImport(json);

  const importFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    try {
      await applyImport(await file.text());
    } catch {
      setReport({ ok: false, message: 'Không đọc được file JSON.' });
    }
  };

  return (
    <section className="enrichment-panel card">
      <header className="enrichment-head">
        <div>
          <span className="eyebrow">DỊCH NGHĨA CAMBRIDGE</span>
          <h2>Dịch nghĩa Cambridge</h2>
        </div>
      </header>
      <p>
        Tạo prompt dịch từ dữ liệu đã crawl (sắp theo level cao→thấp), chạy ở chatbot ngoài
        (ChatGPT/Claude) để dịch sang tiếng Việt. Chatbot sẽ xuất file <b>.json</b> — tải file về
        rồi bấm "Tải file JSON" để import trực tiếp, hoặc copy-paste nội dung vào ô dưới rồi Import.
      </p>
      <div className="enrichment-row">
        <label className="ai-field">
          <span>Số từ mỗi batch (trống = tất cả)</span>
          <input
            type="number"
            min={1}
            value={batchSize}
            onChange={(event) => setBatchSize(event.target.value)}
          />
        </label>
        <div className="ai-actions">
          <button className="solid-button" onClick={() => void generate()} disabled={busy}>
            Tạo prompt dịch
          </button>
        </div>
      </div>
      {prompt && (
        <>
          <label className="ai-field">
            <span>Prompt dịch (GD2)</span>
            <textarea
              className="enrichment-textarea"
              aria-label="Prompt dịch"
              readOnly
              value={prompt}
              rows={12}
              spellCheck={false}
            />
          </label>
          <div className="ai-actions">
            <button className="outline-button is-copy" onClick={() => void copyPrompt()} disabled={busy}>Copy prompt</button>
            <button className="outline-button" onClick={downloadPrompt} disabled={busy}>Tải .txt</button>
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
        <label className="outline-button enrichment-file-button">
          <input
            type="file"
            accept=".json,application/json"
            aria-label="Tải file JSON"
            onChange={(event) => void importFile(event)}
            disabled={busy}
          />
          Tải file JSON
        </label>
        <button className="solid-button" onClick={runImport} disabled={busy || !json.trim()}>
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