export const JIMENG_ORIGIN = 'https://jimeng.jianying.com';
export const JIMENG_MATCH_PATTERN = 'https://jimeng.jianying.com/*';

export const DEFAULT_LANGUAGE = 'zh' as const;

export const GENERATION_MODES = [
  'text2img',
  'img2img',
  'text2video',
  'img2video',
] as const;

export const MODE_LABELS: Record<string, { zh: string; en: string }> = {
  text2img: { zh: '文生图', en: 'Text to Image' },
  img2img: { zh: '图生图', en: 'Image to Image' },
  text2video: { zh: '文生视频', en: 'Text to Video' },
  img2video: { zh: '图生视频', en: 'Image to Video' },
};

// 文生图子模式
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
} as const;
