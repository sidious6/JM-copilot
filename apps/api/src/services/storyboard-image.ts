import type { ShotItem } from '@aigc/shared';
import { logger } from '../lib/logger.js';

export function buildStoryboardImagePrompt(
  shot: ShotItem,
  lang: 'zh' | 'en',
  overallPrompt?: string,
): string {
  const o = overallPrompt?.trim();

  if (lang === 'zh') {
    const lines: string[] = [
      '【任务】生成单张视频分镜参考图：一张静态关键帧画面，用于预览本镜视觉；不是连续视频、不是多格分镜条或漫画格。',
    ];
    if (o) {
      lines.push(`【整体风格】与项目总述在色调、光影、时代感与氛围上保持一致：${o}`);
    }
    lines.push(`【本镜画面】${shot.description}`);
    lines.push(
      `【镜头参考】景别：${shot.scale}。镜头意图（运镜）：${shot.camera}——请用构图、透视、景深与光影表达动感或情绪，单幅完整画面即可。时长「${shot.duration}」仅作节奏参考，不必在画面上写出时间数字。`,
    );
    if (shot.voiceover) {
      lines.push(`【叙事情绪】旁白/台词所暗示的人物状态与情绪，体现在表情、姿态与环境中：${shot.voiceover}`);
    }
    if (shot.sound) {
      lines.push(`【氛围参考】环境声/音乐氛围，转化为画面明暗、空间感与材质：${shot.sound}`);
    }
    lines.push(
      '【画质与约束】电影感单帧，主体清晰、视觉焦点明确、层次丰富；避免出现多格拼接、条幅分镜、无关大字标题；除非画面需要，避免遮挡主体的字幕条。',
    );
    return lines.join('\n');
  }

  const lines: string[] = [
    'Task: One static storyboard keyframe image for video previsualization — a single full-frame still, not a video clip, storyboard strip, or comic panels.',
  ];
  if (o) {
    lines.push(
      `Overall look: Match the project brief for palette, lighting, era, and mood: ${o}`,
    );
  }
  lines.push(`Scene: ${shot.description}`);
  lines.push(
    `Shot reference — Scale: ${shot.scale}. Camera intent: ${shot.camera} — convey motion or emotion through framing, perspective, depth of field, and light in one unified image. Duration "${shot.duration}" is pacing only; do not render timestamps or timecode on the image.`,
  );
  if (shot.voiceover) {
    lines.push(
      `Narrative tone: Reflect implied character state and emotion from dialogue/voiceover in expression, pose, and environment: ${shot.voiceover}`,
    );
  }
  if (shot.sound) {
    lines.push(
      `Atmosphere: Translate ambient sound / music mood into lighting, space, and materials: ${shot.sound}`,
    );
  }
  lines.push(
    'Quality: Cinematic single frame, clear subject, strong focal point, rich layers. Avoid multi-panel layouts, strip layouts, or unrelated large titles; avoid subtitle bars that obscure the subject unless essential to the scene.',
  );
  return lines.join('\n');
}

interface ArkImageParams {
  apiKey: string;
  baseUrl: string;
  model: string;
  prompt: string;
  size: string;
  watermark: boolean;
}

/** 方舟 images/generations：与 Python OpenAI SDK 行为对齐，额外字段写入请求体 */
export async function generateImageViaArk(params: ArkImageParams): Promise<{ url: string }> {
  const base = params.baseUrl.replace(/\/$/, '');
  const url = `${base}/images/generations`;
  const body: Record<string, unknown> = {
    model: params.model,
    prompt: params.prompt,
    size: params.size,
    response_format: 'url',
    watermark: params.watermark,
  };

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  if (!res.ok) {
    logger.warn({ status: res.status, body: text.slice(0, 800) }, 'ark.images.error');
    throw new Error(`ARK image HTTP ${res.status}: ${text.slice(0, 200)}`);
  }

  let data: unknown;
  try {
    data = JSON.parse(text) as { data?: Array<{ url?: string }> };
  } catch {
    throw new Error('Invalid JSON from ARK image API');
  }

  const imageUrl = (data as { data?: Array<{ url?: string }> }).data?.[0]?.url;
  if (!imageUrl) {
    throw new Error('No image URL in ARK response');
  }
  return { url: imageUrl };
}
