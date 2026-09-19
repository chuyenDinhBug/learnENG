import { useCallback, useEffect, useRef, useState } from 'react';
import {
  startCrawl, pauseCrawl, resumeCrawl, stopCrawl, fetchCrawlStatus, fetchGd2Prompt,
  type CrawlStatus, type CrawlStartOptions,
} from './cambridgeCrawlClient';

const POLL_MS = 1500;

type Props = { onRefresh?: () => Promise<void> };

export function CambridgeCrawlPanel({ onRefresh }: Props) {
  const [status, setStatus] = useState<CrawlStatus | null>(null);
  const [minLevel, setMinLevel] = useState('');
  const [limit, setLimit] = useState('');
  const [concurrency, setConcurrency] = useState('2');
  const [delayMs, setDelayMs] = useState('800');
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | null>(null);

  const running = status?.phase === 'running' || status?.phase === 'stopping';
  const active = status?.phase === 'running';

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      setStatus(await fetchCrawlStatus(signal));
      setError('');
    } catch (reason) {
      if (signal?.aborted) return;
      setError('Không có dev-server crawl (chạy bằng npm run dev?); nút crawl chỉ dùng được ở chế độ dev.');
    }
  }, []);

  useEffect(() => {
    const polling = new AbortController();
    void refresh(polling.signal);
    return () => {
      polling.abort();
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [refresh]);

  useEffect(() => {
    if (!running) return;
    const polling = new AbortController();
    timer.current = window.setInterval(() => void refresh(polling.signal), POLL_MS);
    return () => {
      polling.abort();
      if (timer.current) window.clearInterval(timer.current);
    };
  }, [running, refresh]);

  const run = async (action: () => Promise<CrawlStatus>) => {
    setBusy(true);
    setError('');
    try {
      setStatus(await action());
      if (typeof onRefresh === 'function') await onRefresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Có lỗi xảy ra.');
    } finally {
      setBusy(false);
    }
  };

  const handleStart = () => {
    const options: CrawlStartOptions = {};
    if (minLevel) options.minLevel = minLevel;
    const parsedLimit = Number(limit);
    if (limit && Number.isFinite(parsedLimit) && parsedLimit > 0) options.limit = parsedLimit;
    options.concurrency = Math.max(1, Math.min(3, Math.floor(Number(concurrency) || 2)));
    options.delayMs = Math.max(250, Math.min(3000, Math.floor(Number(delayMs) || 800)));
    void run(() => startCrawl(options));
  };

  const generatePrompt = async () => {
    setBusy(true);
    setError('');
    try {
      setPrompt(await fetchGd2Prompt(minLevel || null));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Có lỗi xảy ra.');
    } finally {
      setBusy(false);
    }
  };

  const pending = status?.pendingByLevel ?? {};
  const progressTotal = (status?.counters.done ?? 0) + (status?.counters.failed ?? 0);
  const progressPct = status?.queue ? Math.min(100, Math.round((progressTotal / (progressTotal + status.queue)) * 100)) : 0;

  return (
    <section className="enrichment-panel card">
      <header className="enrichment-head">
        <div>
          <span className="eyebrow">CRAWL CAMBRIDGE</span>
          <h2>Crawl nghĩa Cambridge tự động</h2>
        </div>
      </header>
      <p>
        Chạy <b>{status?.queue.toLocaleString('vi-VN') ?? '…'}</b> từ còn thiếu dữ liệu Cambridge
        (tổng <b>{status?.catalogueTotal.toLocaleString('vi-VN') ?? '…'}</b> từ), thứ tự level cao→thấp.
        Chỉ khả dụng khi mở bằng <code>npm run dev</code>.
      </p>
      <div className="level-filters">
        {(['B2', 'B1', 'A2', 'A1'] as const).map((level) => (
          <button className={minLevel === level ? 'active' : ''} disabled={active} key={level} onClick={() => setMinLevel(minLevel === level ? '' : level)}>
            {level}
            <span>{pending[level] ?? 0}</span>
          </button>
        ))}
      </div>
      <div className="enrichment-row">
        <label className="ai-field">
          <span>Giới hạn từ (trống = hết)</span>
          <input type="number" min={1} disabled={active} value={limit} onChange={(event) => setLimit(event.target.value)} />
        </label>
        <label className="ai-field">
          <span>Browser song song (1–3)</span>
          <input type="number" min={1} max={3} disabled={active} value={concurrency} onChange={(event) => setConcurrency(event.target.value)} />
        </label>
        <label className="ai-field">
          <span>Delay (ms)</span>
          <input type="number" min={250} max={3000} step={50} disabled={active} value={delayMs} onChange={(event) => setDelayMs(event.target.value)} />
        </label>
      </div>
      <div className="ai-actions">
        {(!status || status.phase === 'idle' || status.phase === 'finished') && (
          <button className="solid-button" onClick={handleStart} disabled={busy || running}>
            {busy ? 'Đang khởi động…' : 'Bắt đầu crawl'}
          </button>
        )}
        {status?.phase === 'running' && (
          <>
            <button className="outline-button" disabled={busy} onClick={() => void run(pauseCrawl)}>Tạm dừng</button>
            <button className="outline-button" disabled={busy} onClick={() => void run(stopCrawl)}>Dừng hẳn</button>
          </>
        )}
        {status?.phase === 'paused' && (
          <button className="solid-button" disabled={busy} onClick={() => void run(resumeCrawl)}>Chạy tiếp</button>
        )}
        {status?.phase === 'paused' && (
          <button className="outline-button" disabled={busy} onClick={() => void run(stopCrawl)}>Dừng hẳn</button>
        )}
        {status?.phase === 'running' && (
          <div className="crawl-progress" role="progressbar" aria-valuenow={progressPct}>
            <div className="crawl-progress-fill" style={{ width: `${progressPct}%` }} />
            <span>{progressTotal.toLocaleString('vi-VN')} từ đã xong · {progressPct}%</span>
          </div>
        )}
        {status && status.phase === 'stopping' && (
          <div className="crawl-progress" role="progressbar" aria-valuenow={progressPct}>
            <div className="crawl-progress-fill" style={{ width: `${progressPct}%` }} />
            <span>Đang dừng hẳn… ({progressTotal.toLocaleString('vi-VN')} từ đã xong)</span>
          </div>
        )}
        {status && (status.phase !== 'idle') && (
          <p>
            Đã crawl <b>{status.counters.done}</b> · lỗi <b>{status.counters.failed}</b>
            {status.phase === 'paused' ? ' · đang tạm dừng' : ''}
            {status.phase === 'stopping' ? ' · đang dừng hẳn' : ''}
            {status.phase === 'finished' ? ' · hoàn tất' : ''}
          </p>
        )}
      </div>
      {status && status.log.length > 0 && (
        <ul className="crawl-log">
          {status.log.slice(-8).reverse().map((entry, index) => (
            <li key={`${entry.lemma}-${index}`} className={entry.ok ? 'is-ok' : 'is-error'}>
              {entry.cefr} {entry.lemma} {entry.ok ? '✓' : `✗ ${entry.error ?? ''}`}
            </li>
          ))}
        </ul>
      )}
      <div className="enrichment-row">
        <div className="ai-actions">
          <button className="outline-button" disabled={busy} onClick={() => void generatePrompt()}>
            Tạo prompt dịch (theo level)
          </button>
        </div>
      </div>
      {prompt && (
        <label className="ai-field">
          <span>Prompt dịch (GD2) — thứ tự level cao→thấp</span>
          <textarea className="enrichment-textarea" aria-label="Prompt dịch" readOnly value={prompt} rows={12} spellCheck={false} />
        </label>
      )}
      {error && <div className="enrichment-report is-error"><p>{error}</p></div>}
    </section>
  );
}