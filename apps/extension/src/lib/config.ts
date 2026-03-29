export type StorageMode = 'local' | 'cloud';

export const config = {
  SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL || '',
  SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY || '',
  API_BASE_URL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000',
} as const;

const STORAGE_MODE_KEY = 'copilot_storage_mode';
const API_KEY_KEY = 'copilot_api_key';
const API_BASE_URL_KEY = 'copilot_api_base_url';
const API_MODEL_KEY = 'copilot_api_model';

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

export async function getApiKeyConfig(): Promise<ApiKeyConfig> {
  const result = await chrome.storage.local.get([API_KEY_KEY, API_BASE_URL_KEY, API_MODEL_KEY]);
  return {
    apiKey: (result[API_KEY_KEY] as string) || '',
    apiBaseUrl: (result[API_BASE_URL_KEY] as string) || '',
    apiModel: (result[API_MODEL_KEY] as string) || '',
  };
}

export async function setApiKeyConfig(cfg: Partial<ApiKeyConfig>): Promise<void> {
  const updates: Record<string, string> = {};
  if (cfg.apiKey !== undefined) updates[API_KEY_KEY] = cfg.apiKey;
  if (cfg.apiBaseUrl !== undefined) updates[API_BASE_URL_KEY] = cfg.apiBaseUrl;
  if (cfg.apiModel !== undefined) updates[API_MODEL_KEY] = cfg.apiModel;
  await chrome.storage.local.set(updates);
}
