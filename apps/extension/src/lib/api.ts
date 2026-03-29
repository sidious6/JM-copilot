import { config, getStorageMode, getApiKeyConfig } from './config';
import type { SSEEvent, GenerationMode } from '@aigc/shared';

function generateUUID(): string {
  return crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const mode = await getStorageMode();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Storage-Mode': mode,
  };

  if (mode === 'cloud') {
    try {
      const { supabase } = await import('./supabase');
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (token) headers['Authorization'] = `Bearer ${token}`;
    } catch { /* supabase not configured */ }
  }

  const apiConfig = await getApiKeyConfig();
  if (apiConfig.apiKey) headers['X-API-Key'] = apiConfig.apiKey;
  if (apiConfig.apiBaseUrl) headers['X-API-Base-URL'] = apiConfig.apiBaseUrl;
  if (apiConfig.apiModel) headers['X-API-Model'] = apiConfig.apiModel;

  return headers;
}

// SSE stream parser: calls onEvent for each parsed SSE data line
export async function fetchSSE(
  url: string,
  body: Record<string, unknown>,
  onEvent: (event: SSEEvent) => void,
  onDone: (headers: Headers) => void,
  onError: (err: string) => void,
  extraHeaders?: Record<string, string>,
): Promise<void> {
  const headers = await getAuthHeaders();

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { ...headers, ...extraHeaders },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ message: res.statusText }));
      onError(err.message || `HTTP ${res.status}`);
      return;
    }

    const responseHeaders = res.headers;
    const reader = res.body?.getReader();
    if (!reader) { onError('No response body'); return; }

    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const event = JSON.parse(line.slice(6)) as SSEEvent;
            onEvent(event);
          } catch { /* skip malformed */ }
        }
      }
    }

    onDone(responseHeaders);
  } catch (err) {
    onError(err instanceof Error ? err.message : 'Network error');
  }
}

// Start generation (POST /v1/generations -> SSE stream)
export function startGeneration(
  mode: GenerationMode,
  promptBrief: string,
  assetText: string | undefined,
  assetIds: string[],
  onEvent: (event: SSEEvent) => void,
  onDone: (headers: Headers) => void,
  onError: (err: string) => void,
  pageContext?: Record<string, string | undefined>,
): void {
  fetchSSE(
    `${config.API_BASE_URL}/v1/generations`,
    {
      mode,
      prompt_brief: promptBrief,
      asset_text: assetText,
      asset_ids: assetIds.length > 0 ? assetIds : undefined,
      page_context: pageContext,
    },
    onEvent,
    onDone,
    onError,
    { 'Idempotency-Key': generateUUID() },
  );
}

// Start batch variant generation (POST /v1/variants -> SSE stream)
export function startVariantGeneration(
  baseDescription: string,
  variantLabels: string[],
  onEvent: (event: SSEEvent) => void,
  onDone: (headers: Headers) => void,
  onError: (err: string) => void,
  pageContext?: Record<string, string | undefined>,
): void {
  fetchSSE(
    `${config.API_BASE_URL}/v1/variants`,
    {
      base_description: baseDescription,
      variant_labels: variantLabels,
      page_context: pageContext,
    },
    onEvent,
    onDone,
    onError,
  );
}

// Continue conversation (POST /v1/conversations/:id/messages:stream -> SSE)
export function continueChat(
  conversationId: string,
  content: string,
  intent: string | undefined,
  onEvent: (event: SSEEvent) => void,
  onDone: (headers: Headers) => void,
  onError: (err: string) => void,
): void {
  fetchSSE(
    `${config.API_BASE_URL}/v1/conversations/${conversationId}/messages:stream`,
    { content, intent },
    onEvent,
    onDone,
    onError,
  );
}

// -- History REST APIs --

export interface ConversationItem {
  id: string;
  mode: string;
  title: string;
  status: string;
  created_at: string;
  last_message_at: string;
}

export async function fetchHistory(
  limit = 30,
  offset = 0,
  search = '',
): Promise<{ conversations: ConversationItem[]; has_more: boolean }> {
  const headers = await getAuthHeaders();
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (search) params.set('search', search);

  const res = await fetch(`${config.API_BASE_URL}/v1/history?${params}`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function deleteConversation(id: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${config.API_BASE_URL}/v1/history/${id}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

// -- Favorites REST APIs --

export interface FavoriteItem {
  id: string;
  created_at: string;
  message: {
    id: string;
    conversation_id: string;
    role: string;
    content_text: string;
    content_json: import('@aigc/shared').BilingualResult | null;
    created_at: string;
  } | null;
}

export async function fetchFavorites(
  limit = 30,
  offset = 0,
): Promise<{ favorites: FavoriteItem[]; has_more: boolean }> {
  const headers = await getAuthHeaders();
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });

  const res = await fetch(`${config.API_BASE_URL}/v1/favorites?${params}`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function addFavorite(messageId: string): Promise<{ id: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${config.API_BASE_URL}/v1/favorites`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ message_id: messageId }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function removeFavorite(id: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${config.API_BASE_URL}/v1/favorites/${id}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

// -- Conversation REST APIs --

export interface MessageItem {
  id: string;
  role: 'user' | 'assistant';
  content_text: string;
  content_json: import('@aigc/shared').BilingualResult | null;
  created_at: string;
}

export async function fetchConversation(id: string): Promise<{
  id: string;
  status: string;
  last_message_id: string | null;
  updated_at: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${config.API_BASE_URL}/v1/conversations/${id}`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function fetchMessages(
  conversationId: string,
  limit = 50,
): Promise<{ messages: MessageItem[]; has_more: boolean }> {
  const headers = await getAuthHeaders();
  const params = new URLSearchParams({ limit: String(limit) });
  const res = await fetch(
    `${config.API_BASE_URL}/v1/conversations/${conversationId}/messages?${params}`,
    { headers },
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// -- Presets REST APIs --

export interface PresetItem {
  id: string;
  name: string;
  mode: string;
  controls_json: {
    prompt_brief?: string;
    asset_text?: string;
  };
  created_at: string;
}

export async function fetchPresets(
  limit = 50,
  offset = 0,
): Promise<{ presets: PresetItem[]; has_more: boolean }> {
  const headers = await getAuthHeaders();
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  const res = await fetch(`${config.API_BASE_URL}/v1/presets?${params}`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function createPreset(
  name: string,
  mode: string,
  controlsJson: { prompt_brief?: string; asset_text?: string },
): Promise<{ id: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${config.API_BASE_URL}/v1/presets`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name, mode, controls_json: controlsJson }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function deletePreset(id: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${config.API_BASE_URL}/v1/presets/${id}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

// -- Assets REST APIs --

export interface AssetItem {
  id: string;
  storage_path: string;
  mime: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  created_at: string;
  url: string | null;
}

export async function uploadAsset(file: File): Promise<AssetItem> {
  const headers = await getAuthHeaders();
  delete headers['Content-Type'];
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${config.API_BASE_URL}/v1/assets`, {
    method: 'POST',
    headers,
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
    throw new Error(err.message || `HTTP ${res.status}`);
  }
  return res.json();
}

export async function fetchAssets(
  limit = 30,
  offset = 0,
): Promise<{ assets: AssetItem[]; has_more: boolean }> {
  const headers = await getAuthHeaders();
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  const res = await fetch(`${config.API_BASE_URL}/v1/assets?${params}`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function deleteAsset(id: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${config.API_BASE_URL}/v1/assets/${id}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

export async function getAssetUrl(id: string): Promise<string | null> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${config.API_BASE_URL}/v1/assets/${id}/url`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data.url;
}
