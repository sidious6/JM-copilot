export type StorageMode = 'local' | 'cloud';

export const config = {
  SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL || '',
  SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
  API_BASE_URL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000',
} as const;

const COPILOT_BACKEND_URL_KEY = 'copilot_backend_url';

let copilotBackendUrlCache: string = config.API_BASE_URL.replace(/\/$/, '');

export function getCopilotBackendUrlSync(): string {
  return copilotBackendUrlCache;
}

export async function hydrateCopilotBackendFromStorage(): Promise<void> {
  const { [COPILOT_BACKEND_URL_KEY]: stored } = await chrome.storage.local.get(COPILOT_BACKEND_URL_KEY);
  const raw = typeof stored === 'string' ? stored.trim() : '';
  copilotBackendUrlCache = (raw || config.API_BASE_URL).replace(/\/$/, '');
}

export async function setCopilotBackendUrl(url: string): Promise<void> {
  const v = url.trim() || config.API_BASE_URL;
  await chrome.storage.local.set({ [COPILOT_BACKEND_URL_KEY]: v });
  copilotBackendUrlCache = v.replace(/\/$/, '');
}

/** 本地 API 返回的 `/v1/assets/file/...` 需拼成绝对地址，否则在扩展页里会当成 chrome-extension 相对路径 */
export function resolveAssetPublicUrl(url: string | null | undefined): string | null {
  if (url == null || url === '') return null;
  const t = url.trim();
  if (/^https?:\/\//i.test(t)) return t;
  const base = getCopilotBackendUrlSync();
  const path = t.startsWith('/') ? t : `/${t}`;
  return `${base}${path}`;
}

const STORAGE_MODE_KEY = 'copilot_storage_mode';
const API_KEY_KEY = 'copilot_api_key';
const API_BASE_URL_KEY = 'copilot_api_base_url';
const API_MODEL_KEY = 'copilot_api_model';

/** 构建时写入。不要把真实 Key 放进 VITE_*，否则会打进扩展包。推荐在设置页填写。 */
export function getBuildTimeApiDefaults(): ApiKeyConfig {
  return {
    apiKey: import.meta.env.VITE_ARK_API_KEY ?? '',
    apiBaseUrl: import.meta.env.VITE_ARK_BASE_URL ?? '',
    apiModel: import.meta.env.VITE_ARK_MODEL ?? '',
  };
}

export async function getStorageMode(): Promise<StorageMode> {
  const result = await chrome.storage.local.get(STORAGE_MODE_KEY);
  return (result[STORAGE_MODE_KEY] as StorageMode) || 'local';
}

export async function setStorageMode(mode: StorageMode): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_MODE_KEY]: mode });
}

export interface ApiKeyConfig {
  apiKey: string;
  apiBaseUrl: string;
  apiModel: string;
}

function pickStoredOrDefault(
  stored: Record<string, unknown>,
  key: string,
  defaultVal: string,
): string {
  if (Object.prototype.hasOwnProperty.call(stored, key)) {
    return String(stored[key] ?? '');
  }
  return defaultVal;
}

export async function getApiKeyConfig(): Promise<ApiKeyConfig> {
  const result = await chrome.storage.local.get([API_KEY_KEY, API_BASE_URL_KEY, API_MODEL_KEY]);
  const defaults = getBuildTimeApiDefaults();
  return {
    apiKey: pickStoredOrDefault(result, API_KEY_KEY, defaults.apiKey),
    apiBaseUrl: pickStoredOrDefault(result, API_BASE_URL_KEY, defaults.apiBaseUrl),
    apiModel: pickStoredOrDefault(result, API_MODEL_KEY, defaults.apiModel),
  };
}

export async function setApiKeyConfig(cfg: Partial<ApiKeyConfig>): Promise<void> {
  const updates: Record<string, string> = {};
  if (cfg.apiKey !== undefined) updates[API_KEY_KEY] = cfg.apiKey;
  if (cfg.apiBaseUrl !== undefined) updates[API_BASE_URL_KEY] = cfg.apiBaseUrl;
  if (cfg.apiModel !== undefined) updates[API_MODEL_KEY] = cfg.apiModel;
  await chrome.storage.local.set(updates);
}
