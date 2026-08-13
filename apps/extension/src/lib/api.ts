import {
  getStorageMode,
  getApiKeyConfig,
  resolveAssetPublicUrl,
  getCopilotBackendUrlSync,
  setCopilotBackendUrl,
  config,
} from './config';
import type {
  SSEEvent,
  GenerationMode,
  StoryboardImageRequest,
  StoryboardImageResponse,
  AssistantContentJson,
} from '@aigc/shared';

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

/** Service Worker 拉取图片二进制时不要带 application/json，避免部分运行环境误判 */
export async function getAuthHeadersForImageFetch(): Promise<Record<string, string>> {
  const h = await getAuthHeaders();
  const next = { ...h };
  delete next['Content-Type'];
  return next;
}

// SSE stream parser: calls onEvent for each parsed SSE data line
export async function fetchSSE(
  url: string,
  body: Record<string, unknown>,
  onEvent: (event: SSEEvent) => void,
  onDone: (headers: Headers) => void,
  onError: (err: string) => void,
  extraHeaders?: Record<string, string>,
  maxRetries = 2,
): Promise<void> {
  const headers = await getAuthHeaders();

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { ...headers, ...extraHeaders },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: res.statusText }));
        // 4xx 不重试
        if (res.status >= 400 && res.status < 500) {
          onError(err.message || `HTTP ${res.status}`);
          return;
        }
        // 5xx 可重试
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, (attempt + 1) * 2000));
          continue;
        }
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
      return;
    } catch (err) {
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, (attempt + 1) * 2000));
        continue;
      }
      onError(err instanceof Error ? err.message : 'Network error');
    }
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
    `${getCopilotBackendUrlSync()}/v1/generations`,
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

/** 视频分镜单帧：方舟文生图（需服务端配置 ARK_IMAGE_MODEL） */
export async function generateStoryboardImage(
  body: StoryboardImageRequest,
): Promise<StoryboardImageResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/storyboard-images`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as
    | { message?: string; image_url?: string; asset_id?: string }
    | null;
  if (!res.ok) {
    throw new Error(data?.message || `HTTP ${res.status}`);
  }
  if (!data?.image_url) {
    throw new Error('响应缺少 image_url');
  }
  return { image_url: data.image_url, asset_id: data.asset_id };
}

// Start batch variant generation (POST /v1/variants -> SSE stream)
export function startVariantGeneration(
  baseDescription: string,
  variantLabels: string[],
  assetIds: string[],
  onEvent: (event: SSEEvent) => void,
  onDone: (headers: Headers) => void,
  onError: (err: string) => void,
  pageContext?: Record<string, string | undefined>,
): void {
  fetchSSE(
    `${getCopilotBackendUrlSync()}/v1/variants`,
    {
      base_description: baseDescription,
      variant_labels: variantLabels,
      asset_ids: assetIds.length > 0 ? assetIds : undefined,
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
  canvasContext?: string,
): void {
  const body: Record<string, unknown> = { content, intent };
  if (canvasContext) body.canvas_context = canvasContext;
  fetchSSE(
    `${getCopilotBackendUrlSync()}/v1/conversations/${conversationId}/messages:stream`,
    body,
    onEvent,
    onDone,
    onError,
  );
}

export interface ArkServerHints {
  base_url: string;
  model: string;
  image_model: string;
  has_server_api_key: boolean;
  has_image_model: boolean;
  /** 服务端自报公网根地址，扩展用于自动对齐 Copilot API（与构建时 VITE_API_BASE_URL 可能不一致时） */
  copilot_api_base_url?: string;
}

export async function fetchArkServerHints(): Promise<ArkServerHints> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/config/ark-hints`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json() as Promise<ArkServerHints>;
}

/**
 * 启动时探测可连通的 Copilot 根地址并写入 storage（多候选 + 服务端自报 URL）。
 * 本地模式无需登录即可命中；云端需已登录且请求带 Bearer。
 */
export async function discoverAndSyncCopilotBackend(): Promise<void> {
  const headers = await getAuthHeaders();
  const seen = new Set<string>();
  const candidates: string[] = [];
  const push = (u: string) => {
    const b = u.replace(/\/$/, '');
    if (b && !seen.has(b)) {
      seen.add(b);
      candidates.push(b);
    }
  };
  push(getCopilotBackendUrlSync());
  push(config.API_BASE_URL);
  push('http://127.0.0.1:3000');
  push('http://localhost:3000');

  for (const base of candidates) {
    try {
      const res = await fetch(`${base}/v1/config/ark-hints`, { headers });
      if (!res.ok) continue;
      const data = (await res.json()) as ArkServerHints;
      const hinted = data.copilot_api_base_url?.trim();
      const next = (hinted || base).replace(/\/$/, '');
      await setCopilotBackendUrl(next);
      return;
    } catch {
      /* try next */
    }
  }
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
  mode = '',
): Promise<{ conversations: ConversationItem[]; has_more: boolean }> {
  const headers = await getAuthHeaders();
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (search) params.set('search', search);
  if (mode) params.set('mode', mode);

  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/history?${params}`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function deleteConversation(id: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/history/${id}`, {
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
    content_json: AssistantContentJson | null;
    created_at: string;
  } | null;
}

export async function fetchFavorites(
  limit = 30,
  offset = 0,
): Promise<{ favorites: FavoriteItem[]; has_more: boolean }> {
  const headers = await getAuthHeaders();
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });

  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/favorites?${params}`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function addFavorite(messageId: string): Promise<{ id: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/favorites`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ message_id: messageId }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function removeFavorite(id: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/favorites/${id}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

// -- Conversation REST APIs --

/** 用户消息可带参考图 id；助手消息为结构化生成结果 */
export type UserMessageContentJson = { asset_ids?: string[] };

export type MessageItem =
  | {
      id: string;
      role: 'user';
      content_text: string;
      content_json: UserMessageContentJson | null;
      created_at: string;
    }
  | {
      id: string;
      role: 'assistant';
      content_text: string;
      content_json: AssistantContentJson | null;
      created_at: string;
    };

export async function fetchConversation(id: string): Promise<{
  id: string;
  mode: string;
  status: string;
  last_message_id: string | null;
  updated_at: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/conversations/${id}`, { headers });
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
    `${getCopilotBackendUrlSync()}/v1/conversations/${conversationId}/messages?${params}`,
    { headers },
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** 持久化分镜关键帧 URL 与 asset id 到助手消息（与历史/重进会话展示一致） */
export async function patchMessageShotImages(
  conversationId: string,
  messageId: string,
  payload: {
    shot_image_urls: Record<string, string>;
    shot_image_asset_ids?: Record<string, string>;
  },
): Promise<void> {
  const headers = await getAuthHeaders();
  const body: Record<string, unknown> = { shot_image_urls: payload.shot_image_urls };
  if (payload.shot_image_asset_ids && Object.keys(payload.shot_image_asset_ids).length > 0) {
    body.shot_image_asset_ids = payload.shot_image_asset_ids;
  }
  const res = await fetch(
    `${getCopilotBackendUrlSync()}/v1/conversations/${conversationId}/messages/${messageId}`,
    {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    throw new Error(t || `HTTP ${res.status}`);
  }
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
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/presets?${params}`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function createPreset(
  name: string,
  mode: string,
  controlsJson: { prompt_brief?: string; asset_text?: string },
): Promise<{ id: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/presets`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ name, mode, controls_json: controlsJson }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function deletePreset(id: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/presets/${id}`, {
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

function withAbsoluteAssetUrl(item: AssetItem): AssetItem {
  return { ...item, url: resolveAssetPublicUrl(item.url) };
}

export async function uploadAsset(file: File): Promise<AssetItem> {
  const headers = await getAuthHeaders();
  delete headers['Content-Type'];
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/assets`, {
    method: 'POST',
    headers,
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: `HTTP ${res.status}` }));
    throw new Error(err.message || `HTTP ${res.status}`);
  }
  const raw = (await res.json()) as AssetItem;
  return withAbsoluteAssetUrl(raw);
}

export async function fetchAssets(
  limit = 30,
  offset = 0,
): Promise<{ assets: AssetItem[]; has_more: boolean }> {
  const headers = await getAuthHeaders();
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/assets?${params}`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json() as { assets: AssetItem[]; has_more: boolean };
  return {
    ...data,
    assets: data.assets.map(withAbsoluteAssetUrl),
  };
}

export async function deleteAsset(id: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/assets/${id}`, {
    method: 'DELETE',
    headers,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}

export async function getAssetUrl(id: string): Promise<string | null> {
  const headers = await getAuthHeaders();
  const res = await fetch(`${getCopilotBackendUrlSync()}/v1/assets/${id}/url`, { headers });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json() as { url: string | null };
  return resolveAssetPublicUrl(data.url);
}
