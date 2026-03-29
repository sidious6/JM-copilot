import type { GenerationMode, PageContext } from '@aigc/shared';
import { loadTemplate, renderTemplate } from './template-loader';
import { buildVideoMethodology } from './video-methodology';

const MODE_DESCRIPTIONS: Record<GenerationMode, string> = {
  text2img: '文生图 (Text to Image)',
  img2img: '图生图 (Image to Image)',
  text2video: '文生视频 (Text to Video)',
  img2video: '图生视频 (Image to Video)',
};

const VIDEO_MODES: GenerationMode[] = ['text2video', 'img2video'];

function isVideoMode(mode: GenerationMode): boolean {
  return VIDEO_MODES.includes(mode);
}

function buildPageContextSection(ctx?: PageContext): string {
  if (!ctx || !ctx.creationType) return '';

  const lines: string[] = ['', '当前即梦页面配置（请据此调整 params 建议）:'];
  lines.push(`- 创作类型: ${ctx.creationType}`);
  if (ctx.preference) {
    lines.push(`- 生成偏好: ${ctx.preference === 'image' ? '图片' : ctx.preference === 'video' ? '视频' : ctx.preference}`);
  }
  if (ctx.aspectRatio) {
    lines.push(`- 画幅比例: ${ctx.aspectRatio}`);
  }
  if (ctx.model) {
    lines.push(`- 使用模型: ${ctx.model}`);
  }
  if (ctx.resolution) {
    lines.push(`- 分辨率: ${ctx.resolution}`);
  }
  if (ctx.videoMode) {
    lines.push(`- 生成方式: ${ctx.videoMode}`);
  }
  if (ctx.duration) {
    lines.push(`- 视频时长: ${ctx.duration}`);
  }

  lines.push('');
  lines.push('重要: 用户已在即梦页面选好了以上配置，params 建议应与这些配置保持一致。');
  lines.push('- 不要建议与用户已选比例不同的画幅');
  lines.push('- 不要建议用户已选之外的分辨率或时长');
  lines.push('- 如果比例是"智能"，则可以根据画面内容推荐合适比例');
  lines.push('- 只关注即梦平台实际支持的参数（画幅比例、清晰度/分辨率、视频时长、运镜方式等）');
  lines.push('- 严禁输出 Stable Diffusion / ComfyUI 风格的参数（如采样步数、CFG权重、高清修复、去噪强度、采样器等），即梦平台不支持这些参数');
  lines.push('- 视频模式下可根据生成方式特点给出针对性建议');

  return lines.join('\n');
}

function buildOutputSchema(video: boolean): string {
  const suggestionsSchema = `"suggestions": [
      { "label": "简短按钮文案", "intent": "具体优化指令" }
    ]`;

  if (video) {
    return `输出格式（严格 JSON，不要包含 markdown 代码块标记）:
{
  "zh": {
    "prompt": "中文总述（整体风格、氛围、色调等统领性描述）",
    "negative": "中文负向描述",
    "params": "中文参数建议",
    "shots": [
      { "shot": 1, "scale": "景别", "description": "画面描述", "camera": "运镜方式", "duration": "建议时长", "voiceover": "文案/旁白（可选）", "sound": "音乐/音效（可选）" },
      { "shot": 2, "scale": "景别", "description": "画面描述", "camera": "运镜方式", "duration": "建议时长" }
    ],
    ${suggestionsSchema}
  },
  "en": {
    "prompt": "English overview (overall style, mood, tone)",
    "negative": "English negative prompt",
    "params": "English parameter suggestions",
    "shots": [
      { "shot": 1, "scale": "shot scale", "description": "scene description", "camera": "camera movement", "duration": "suggested duration", "voiceover": "voiceover/dialogue (optional)", "sound": "music/sfx (optional)" },
      { "shot": 2, "scale": "shot scale", "description": "scene description", "camera": "camera movement", "duration": "suggested duration" }
    ],
    ${suggestionsSchema}
  }
}`;
  }

  return `输出格式（严格 JSON，不要包含 markdown 代码块标记）:
{
  "zh": {
    "prompt": "中文主 Prompt",
    "negative": "中文负向描述",
    "params": "中文参数建议",
    ${suggestionsSchema}
  },
  "en": {
    "prompt": "English main prompt",
    "negative": "English negative prompt",
    "params": "English parameter suggestions",
    ${suggestionsSchema}
  }
}`;
}

export function buildSystemPrompt(mode: GenerationMode, pageContext?: PageContext): string {
  const video = isVideoMode(mode);

  const videoRequirements = video
    ? `\n- 视频模式必须输出 shots 分镜数组，每个分镜包含 shot(编号)、scale(景别)、description(画面描述)、camera(运镜方式)、duration(建议时长)，以及可选的 voiceover(文案/旁白)、sound(音乐/音效)
- 分镜数量根据内容复杂度决定，通常 3-6 个镜头
- prompt 字段作为总述，描述整体风格、氛围、色调，不要重复分镜内容
- 景别(scale)和运镜(camera)必须分开写，不要混在一起
- voiceover 填写台词或旁白文案，sound 填写背景音乐或音效描述，无需要时可省略
- duration 要合理分配，总时长应与用户选择的视频时长匹配

${buildVideoMethodology(pageContext?.videoMode, pageContext?.duration)}`
    : '';

  const template = loadTemplate('system-base');
  return renderTemplate(template, {
    modeDescription: MODE_DESCRIPTIONS[mode],
    pageContextSection: buildPageContextSection(pageContext),
    promptFieldDesc: video
      ? '总述（整体风格、氛围、色调等统领性描述）'
      : '主 Prompt（描述画面/视频的核心内容、风格、构图、光影、质感等）',
    shotsFieldDesc: video
      ? '\n   - shots: 分镜数组（每个镜头的景别、运镜方式、画面内容、文案/旁白、音乐/音效、建议时长）'
      : '',
    outputSchema: buildOutputSchema(video),
    videoRequirements: videoRequirements,
  });
}

export function buildUserMessage(
  promptBrief: string,
  assetText?: string,
  assetInfo?: string,
): string {
  let msg = `需求描述: ${promptBrief}`;
  if (assetText) {
    msg += `\n素材描述: ${assetText}`;
  }
  if (assetInfo) {
    msg += `\n参考图信息:\n${assetInfo}`;
  }
  return msg;
}

// 变体模式输出格式
function buildVariantOutputSchema(variantLabels: string[]): string {
  const exampleVariants = variantLabels.map((label, i) => ({
    label,
    zh: { prompt: `中文变体${i + 1} Prompt`, negative: '中文负向描述' },
    en: { prompt: `English variant ${i + 1} prompt`, negative: 'English negative prompt' },
  }));

  return `输出格式（严格 JSON，不要包含 markdown 代码块标记）:
{
  "base_style": "统一风格基准描述（画风/色调/构图/质感关键词）",
  "params": "参数建议（画幅比例、分辨率等即梦平台参数）",
  "variants": ${JSON.stringify(exampleVariants, null, 4)}
}`;
}

export function buildVariantSystemPrompt(variantLabels: string[], pageContext?: PageContext): string {
  const template = loadTemplate('system-variant');
  return renderTemplate(template, {
    pageContextSection: buildPageContextSection(pageContext),
    outputSchema: buildVariantOutputSchema(variantLabels),
  });
}

export function buildVariantUserMessage(baseDescription: string, variantLabels: string[]): string {
  return `基底描述: ${baseDescription}\n变体标签: ${variantLabels.join(' / ')}`;
}
