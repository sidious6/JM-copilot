import type { GenerationMode } from './types';

export const JIMENG_ORIGIN = 'https://jimeng.jianying.com';
export const JIMENG_MATCH_PATTERN = 'https://jimeng.jianying.com/*';

export const DEFAULT_LANGUAGE = 'zh' as const;

export const GENERATION_MODES = ['image', 'video'] as const;

/** 画布模式不在主模式切换中展示，仅作为视频模式的子入口 */
export const ALL_MODES = ['image', 'video', 'canvas'] as const;

export const MODE_LABELS: Record<GenerationMode, { zh: string; en: string }> = {
  image: { zh: '图片', en: 'Image' },
  video: { zh: '视频', en: 'Video' },
  canvas: { zh: '画布', en: 'Canvas' },
};

/** 请求体 / 旧库中的 mode 字符串转为当前两档；无法识别时返回 null */
export function coerceGenerationMode(input: string): GenerationMode | null {
  const t = input.trim();
  if (t === 'image' || t === 'text2img' || t === 'img2img') return 'image';
  if (t === 'video' || t === 'text2video' || t === 'img2video') return 'video';
  if (t === 'canvas') return 'canvas';
  return null;
}

/** 读库或展示用：旧四档与空值映射为 image / video */
export function normalizeGenerationMode(raw: string | null | undefined): GenerationMode {
  if (!raw) return 'image';
  return coerceGenerationMode(raw) ?? 'image';
}

export function getModeLabel(raw: string): { zh: string; en: string } {
  return MODE_LABELS[normalizeGenerationMode(raw)];
}

// 图片模式子类型（标准 / 批量变体）
export type Text2ImgSubMode = 'standard' | 'variant';
export const TEXT2IMG_SUB_MODE_LABELS: Record<Text2ImgSubMode, string> = {
  standard: '标准',
  variant: '批量变体',
};

// SSE event names
export const SSE_EVENTS = {
  MESSAGE_START: 'message.start',
  MESSAGE_DELTA: 'message.delta',
  MESSAGE_PROGRESS: 'message.progress',
  MESSAGE_END: 'message.end',
  ERROR: 'error',
} as const;

// Chrome message actions (Side Panel <-> Service Worker <-> Content Script)
export const MSG_ACTIONS = {
  FILL_PROMPT: 'FILL_PROMPT',
  FILL_RESULT: 'FILL_RESULT',
  COPY_FALLBACK: 'COPY_FALLBACK',
  READ_PAGE_CONTEXT: 'READ_PAGE_CONTEXT',
  /** 保留常量名；当前由侧栏 base64 注入，不经 SW */
  UPLOAD_REFERENCE_TO_JIMENG: 'UPLOAD_REFERENCE_TO_JIMENG',
  INJECT_REFERENCE_BLOBS: 'INJECT_REFERENCE_BLOBS',
} as const;
