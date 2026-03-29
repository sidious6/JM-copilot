// -- Mode --
export type GenerationMode = 'text2img' | 'img2img' | 'text2video' | 'img2video';

// -- Prompt Result (zh/en) --
export interface ShotItem {
  shot: number;
  scale: string;
  camera: string;
  description: string;
  voiceover?: string;
  sound?: string;
  duration: string;
}

export interface SuggestionItem {
  label: string;
  intent: string;
}

export interface VariantItem {
  label: string;
  zh: { prompt: string; negative: string };
  en: { prompt: string; negative: string };
}

export interface VariantResult {
  base_style: string;
  params?: string;
  variants: VariantItem[];
}

export interface PromptResult {
  prompt: string;
  negative: string;
  params: string;
  shots?: ShotItem[];
  suggestions?: SuggestionItem[];
  variants?: VariantItem[];
}

export interface BilingualResult {
  zh: PromptResult;
  en: PromptResult;
}

// -- SSE Events --
export type SSEEventType =
  | 'message.start'
  | 'message.delta'
  | 'message.progress'
  | 'message.end'
  | 'error';

export interface SSEMessageStart {
  type: 'message.start';
  message_id: string;
  role: 'assistant';
}

export interface SSEMessageDelta {
  type: 'message.delta';
  delta: string;
}

export interface SSEMessageProgress {
  type: 'message.progress';
  stage: string;
}

export interface SSEMessageEnd {
  type: 'message.end';
  message_id: string;
  result: BilingualResult;
  usage: UsageInfo;
}

export interface SSEError {
  type: 'error';
  code: string;
  message: string;
  retryable: boolean;
}

export type SSEEvent =
  | SSEMessageStart
  | SSEMessageDelta
  | SSEMessageProgress
  | SSEMessageEnd
  | SSEError;

// -- Usage --
export interface UsageInfo {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

// -- API Request/Response --
export interface GenerationRequest {
  mode: GenerationMode;
  prompt_brief: string;
  asset_text?: string;
  asset_ids?: string[];
  controls?: Record<string, unknown>;
}

export interface GenerationResponse {
  conversation_id: string;
  message_id: string;
  status: 'running';
}

export interface ChatRequest {
  content: string;
  intent?: string;
}

export interface ConversationStatus {
  id: string;
  status: 'running' | 'finished' | 'failed';
  last_message_id: string | null;
  updated_at: string;
}

export interface MessageRecord {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant';
  content_text: string;
  content_json: BilingualResult | null;
  created_at: string;
}

// -- Prompt Config --
export interface QuickAction {
  id: string;
  label_zh: string;
  label_en: string;
  intent: string;
}

export interface PromptConfig {
  config_version: string;
  modes: GenerationMode[];
  quick_actions: QuickAction[];
  output_schema: Record<string, unknown>;
  compat_rules: Record<string, unknown>;
}

// -- Error Codes --
export type ErrorCode =
  | 'AUTH_INVALID'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'RATE_LIMITED'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_ERROR'
  | 'INTERNAL_ERROR';

export interface APIError {
  code: ErrorCode;
  message: string;
}

// -- Fill Command (Side Panel -> Content Script) --
export interface FillCommand {
  mode: GenerationMode;
  prompt: string;
  negative: string;
  params: string;
}

// -- Page Context (Content Script -> Side Panel) --
export interface PageContext {
  creationType: string;    // "Agent 模式" | "图片生成" | "视频生成" | ...
  preference?: string;     // "image" | "video" (Agent 模式下的生成偏好)
  aspectRatio?: string;    // "3:4" | "16:9" | "1:1" | "智能" | ...
  model?: string;          // "Seedance 2.0" | "图片 4.1" | ...
  resolution?: string;     // "2k" | "4k" (图片模式下的分辨率)
  videoMode?: string;      // "首尾帧" | "全能参考" | "智能多帧" | "主体参考" (视频模式)
  duration?: string;       // "5s" | "12s" | ... (视频模式时长)
}
