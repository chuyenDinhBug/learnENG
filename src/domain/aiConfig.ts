export type AiProviderConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
  enabled: boolean;
  temperature: number;
  maxTokens: number;
};

export const DEFAULT_AI_BASE_URL = 'https://api.openai.com/v1';
export const DEFAULT_AI_MODEL = 'gpt-4o-mini';
export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const OPENROUTER_FREE_MODEL = 'openrouter/free';
const AI_CONFIG_KEY = 'vocab-study:ai-config';
// Dev-only: key comes from the git-ignored .env.local, and is dropped from production bundles.
const DEV_OPENROUTER_KEY: string = import.meta.env.DEV && import.meta.env.MODE !== 'test' ? (import.meta.env.VITE_OPENROUTER_API_KEY ?? '').trim() : '';
const getStorage = (): Pick<Storage, 'getItem' | 'setItem'> | undefined => {
  try { return window.localStorage; } catch { return undefined; }
};

export function defaultAiProviderConfig(): AiProviderConfig {
  if (DEV_OPENROUTER_KEY) {
    return {
      baseUrl: OPENROUTER_BASE_URL,
      apiKey: DEV_OPENROUTER_KEY,
      model: OPENROUTER_FREE_MODEL,
      enabled: true,
      temperature: 0.7,
      maxTokens: 1024, // free router may pick reasoning models that spend tokens thinking
    };
  }
  return {
    baseUrl: DEFAULT_AI_BASE_URL,
    apiKey: '',
    model: DEFAULT_AI_MODEL,
    enabled: false,
    temperature: 0.7,
    maxTokens: 512,
  };
}

export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_AI_BASE_URL;
  if (!/^https?:\/\//i.test(trimmed)) return `https://${trimmed}`;
  return trimmed;
}

export function isLocalBaseUrl(baseUrl: string): boolean {
  try {
    const { hostname } = new URL(baseUrl);
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1' || hostname.endsWith('.local');
  } catch {
    return false;
  }
}

export function normalizeAiConfig(raw: Partial<AiProviderConfig> | null | undefined): AiProviderConfig {
  const defaults = defaultAiProviderConfig();
  const baseUrl = normalizeBaseUrl(typeof raw?.baseUrl === 'string' ? raw.baseUrl : defaults.baseUrl);
  const temperature = typeof raw?.temperature === 'number' && Number.isFinite(raw.temperature)
    ? Math.min(2, Math.max(0, raw.temperature))
    : defaults.temperature;
  const maxTokens = typeof raw?.maxTokens === 'number' && Number.isFinite(raw.maxTokens)
    ? Math.max(1, Math.floor(raw.maxTokens))
    : defaults.maxTokens;
  const model = typeof raw?.model === 'string' && raw.model.trim() ? raw.model.trim() : defaults.model;
  return {
    baseUrl,
    apiKey: typeof raw?.apiKey === 'string' ? raw.apiKey : '',
    model,
    enabled: raw?.enabled === true,
    temperature,
    maxTokens,
  };
}

export function loadAiConfig(storage: Pick<Storage, 'getItem'> = getStorage() ?? window.localStorage): AiProviderConfig {
  try {
    const raw = storage.getItem(AI_CONFIG_KEY);
    if (!raw) return defaultAiProviderConfig();
    return normalizeAiConfig(JSON.parse(raw) as Partial<AiProviderConfig>);
  } catch {
    return defaultAiProviderConfig();
  }
}

export function saveAiConfig(config: AiProviderConfig, storage: Pick<Storage, 'setItem'> = getStorage() ?? window.localStorage): void {
  const normalized = normalizeAiConfig(config);
  try { storage.setItem(AI_CONFIG_KEY, JSON.stringify(normalized)); } catch { /* AI config persistence is optional. */ }
}

export function isAiConfigured(config: AiProviderConfig): boolean {
  if (!config.enabled || !config.baseUrl) return false;
  if (!config.model) return false;
  return Boolean(config.apiKey.trim()) || isLocalBaseUrl(config.baseUrl);
}