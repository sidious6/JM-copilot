// -- Mode（仅图片 / 视频两档；参考图可选，由 asset_ids 驱动多模态与 @图片 规则）--
export type GenerationMode = 'image' | 'video' | 'canvas';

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

/** 助手消息落库的 content_json：双语结果 + 分镜「生成画面」关键帧 URL（键为分镜号字符串 "1" "2"） */
export type AssistantContentJson = BilingualResult & {
  shot_image_urls?: Record<string, string>;
  /** 分镜关键帧对应 assets 表 id，历史展示时优先用 GET /v1/assets/:id/url 换 fresh 地址（避免云端签名过期） */
  shot_image_asset_ids?: Record<string, string>;
};

/** POST /v1/storyboard-images：按分镜调用方舟文生图 */
export interface StoryboardImageRequest {
  shot: ShotItem;
  lang: 'zh' | 'en';
  /** 与当前语言一致的总述，用于画面风格对齐 */
  overall_prompt?: string;
}

export interface StoryboardImageResponse {
  /** 与图生图参考图一致：落库后的访问地址（本地多为 `/v1/assets/file/...`） */
  image_url: string;
  /** 写入 assets 表后的 id，便于与历史素材一致管理 */
  asset_id?: string;
}

// -- SSE Events --
// -- SSE Events --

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

// -- Compliance Review --
export type ComplianceRiskLevel = 'low' | 'medium' | 'high';
export type ComplianceIssueSeverity = 'info' | 'warning' | 'error';
export type ComplianceIssueType =
  | 'copyright'      // 版权名称引用
  | 'portrait'       // 真人肖像
  | 'violence'       // 暴力内容
  | 'sensitive'      // 敏感场景
  | 'realism'        // 高仿真标识
  | 'source'         // 素材来源
  | 'game_asset'     // 游戏版权元素
  | 'other';

export interface ComplianceIssue {
  type: ComplianceIssueType;
  severity: ComplianceIssueSeverity;
  original: string;
  revised: string;
  rule: string;
}

export interface ComplianceResult {
  risk_level: ComplianceRiskLevel;
  issues: ComplianceIssue[];
  revised: BilingualResult;
  summary: string;
}

export interface SSEComplianceStart {
  type: 'compliance.start';
}

export interface SSEComplianceEnd {
  type: 'compliance.end';
  compliance: ComplianceResult;
}

export type SSEEventType =
  | 'message.start'
  | 'message.delta'
  | 'message.progress'
  | 'message.end'
  | 'compliance.start'
  | 'compliance.end'
  | 'error';

export type SSEEvent =
  | SSEMessageStart
  | SSEMessageDelta
  | SSEMessageProgress
  | SSEMessageEnd
  | SSEComplianceStart
  | SSEComplianceEnd
  | SSEError;

// -- Canvas Compliance --
export interface CanvasComplianceShotIssue {
  shot_number: number;
  node_id: string;
  issues: { type: string; severity: string; description: string; suggestion: string }[];
}

export interface CanvasComplianceResult {
  risk_level: ComplianceRiskLevel;
  shot_issues: CanvasComplianceShotIssue[];
  overall_summary: string;
}
