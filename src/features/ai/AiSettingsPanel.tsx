import { useState } from 'react';
import {
  isAiConfigured,
  loadAiConfig,
  normalizeAiConfig,
  saveAiConfig,
  type AiProviderConfig,
} from '../../domain/aiConfig';
import { listModels, testAiConnection } from './openAIClient';

type Status = { kind: 'ok' | 'error' | 'idle'; text: string };

export function AiSettingsPanel() {
  const [config, setConfig] = useState<AiProviderConfig>(loadAiConfig);
  const [dirty, setDirty] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState<'' | 'models' | 'test'>('');
  const [status, setStatus] = useState<Status>({ kind: 'idle', text: '' });

  const update = (patch: Partial<AiProviderConfig>) => {
    setConfig(value => ({ ...value, ...patch }));
    setDirty(true);
    setStatus({ kind: 'idle', text: '' });
  };

  const save = () => {
    const normalized = normalizeAiConfig(config);
    saveAiConfig(normalized);
    setConfig(normalized);
    setDirty(false);
    setStatus({ kind: 'ok', text: 'Đã lưu cấu hình. Các tính năng AI có thể dùng ngay.' });
  };

  const loadAvailableModels = async () => {
    setBusy('models');
    setStatus({ kind: 'idle', text: '' });
    try {
      const found = await listModels(normalizeAiConfig(config));
      setModels(found);
      setStatus({ kind: 'ok', text: `${found.length} model tương thích đã tải. Chọn model ở ô bên trên.` });
    } catch (reason) {
      setStatus({ kind: 'error', text: reason instanceof Error ? reason.message : 'Không thể tải danh sách model.' });
    } finally {
      setBusy('');
    }
  };

  const test = async () => {
    setBusy('test');
    setStatus({ kind: 'idle', text: '' });
    try {
      const reply = await testAiConnection(normalizeAiConfig(config));
      setStatus({ kind: 'ok', text: `Kết nối thành công. AI trả lời: “${reply}”` });
    } catch (reason) {
      setStatus({ kind: 'error', text: reason instanceof Error ? reason.message : 'Kết nối không thành công.' });
    } finally {
      setBusy('');
    }
  };

  const ready = isAiConfigured(normalizeAiConfig(config));

  return (
    <section className="ai-config card">
      <header className="ai-config-head">
        <div>
          <span className="eyebrow">TRỢ LÍ AI</span>
          <h2>Cấu hình AI model</h2>
        </div>
        <label className="ai-toggle">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(event) => update({ enabled: event.target.checked })}
            aria-label="Bật AI model"
          />
          <span>Bật</span>
        </label>
      </header>
      <p>
        Kết nối bất kỳ API tương thích OpenAI: ChatGPT, Ollama, LM Studio, Groq, OpenRouter, vLLM….
        Cấu hình chỉ lưu trên thiết bị này.
      </p>

      <label className="ai-field">
        <span>API Base URL</span>
        <input
          value={config.baseUrl}
          onChange={(event) => update({ baseUrl: event.target.value })}
          placeholder="https://api.openai.com/v1"
          spellCheck={false}
        />
        <small>Ví dụ: <code>https://api.openai.com/v1</code> · <code>http://localhost:11434/v1</code> · <code>https://api.groq.com/openai/v1</code></small>
      </label>

      <label className="ai-field">
        <span>API Key</span>
        <span className="ai-password">
          <input
            type={showKey ? 'text' : 'password'}
            value={config.apiKey}
            onChange={(event) => update({ apiKey: event.target.value })}
            placeholder="sk-… (bỏ trống nếu server local không cần key)"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" onClick={() => setShowKey(value => !value)} aria-label={showKey ? 'Ẩn API key' : 'Hiện API key'}>
            {showKey ? 'Ẩn' : 'Hiện'}
          </button>
        </span>
        <small>Không bắt buộc với server local như Ollama/LM Studio.</small>
      </label>

      <label className="ai-field">
        <span>Model</span>
        <span className="ai-model-row">
          <input
            value={config.model}
            onChange={(event) => update({ model: event.target.value })}
            placeholder="gpt-4o-mini"
            list="ai-model-options"
            spellCheck={false}
          />
          <button type="button" onClick={() => void loadAvailableModels()} disabled={busy === 'models'}>
            {busy === 'models' ? 'Đang tải…' : 'Tải models'}
          </button>
        </span>
        <datalist id="ai-model-options">
          {models.map(model => <option key={model} value={model} />)}
        </datalist>
        <small>Bấm “Tải models” để lấy danh sách từ endpoint đã cấu hình.</small>
      </label>

      <div className="ai-field-row">
        <label className="ai-field">
          <span>Nhiệt độ</span>
          <input
            type="number"
            min="0"
            max="2"
            step="0.1"
            value={config.temperature}
            onChange={(event) => update({ temperature: Number(event.target.value) })}
          />
        </label>
        <label className="ai-field">
          <span>Tối đa token</span>
          <input
            type="number"
            min="1"
            step="16"
            value={config.maxTokens}
            onChange={(event) => update({ maxTokens: Number(event.target.value) })}
          />
        </label>
      </div>

      <div className="ai-actions">
        <button className="solid-button" onClick={save} disabled={!dirty}>
          Lưu cấu hình
        </button>
        <button className="outline-button" onClick={() => void test()} disabled={busy === 'test' || !config.model.trim()}>
          {busy === 'test' ? 'Đang kiểm tra…' : 'Kiểm tra kết nối'}
        </button>
      </div>

      <div className="ai-footnote">
        {dirty && <small className="ai-dirty">Có thay đổi chưa lưu.</small>}
        <small className={[`ai-status`, status.kind === 'ok' ? 'is-ok' : status.kind === 'error' ? 'is-error' : ''].join(' ')}>
          {status.kind === 'idle'
            ? (ready ? 'Cấu hình sẵn sàng cho các tính năng AI.' : 'Chưa sẵn sàng: nhập model và bật AI để dùng được.')
            : status.text}
        </small>
      </div>
    </section>
  );
}