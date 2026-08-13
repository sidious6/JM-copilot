import type { ChatCompletionContentPart, ChatCompletionMessageParam } from 'openai/resources/chat/completions';
import type { DataStore, MessageRow } from '../store/types.js';
import { logger } from '../lib/logger.js';

const MAX_VISION_IMAGES = 8;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

async function loadImageParts(
  store: DataStore,
  userId: string,
  assetIds: string[],
): Promise<ChatCompletionContentPart[]> {
  const parts: ChatCompletionContentPart[] = [];
  for (const id of assetIds.slice(0, MAX_VISION_IMAGES)) {
    const asset = await store.getAsset(userId, id);
    if (!asset) continue;
    const buf = await store.readAssetFileBuffer(asset.storage_path);
    if (!buf?.length) continue;
    if (buf.length > MAX_IMAGE_BYTES) {
      logger.warn({ assetId: id, bytes: buf.length }, 'vision.skip.oversize');
      continue;
    }
    const mime = asset.mime || 'image/jpeg';
    const b64 = buf.toString('base64');
    parts.push({
      type: 'image_url',
      image_url: { url: `data:${mime};base64,${b64}`, detail: 'auto' },
    });
  }
  return parts;
}

/** 无参考图时返回纯文本；有图时返回 text + image_url 多段内容 */
export async function buildUserContentWithVision(
  store: DataStore,
  userId: string,
  assetIds: string[] | undefined,
  textBody: string,
): Promise<string | ChatCompletionContentPart[]> {
  if (!assetIds?.length) return textBody;
  const imageParts = await loadImageParts(store, userId, assetIds);
  if (imageParts.length === 0) return textBody;

  const header =
    `${textBody}\n\n【多模态与即梦 @ 编号】下方图片的顺序与即梦输入框中的参考图顺序一致：第 1 张对应「@图片1」，第 2 张对应「@图片2」，以此类推。输出 JSON 时须在 zh/en 的 prompt（图生视频时尚含各分镜 description 等）中，结合用户文字需求与画面内容，**合理规划**在何处写入 @引用以指代具体参考图；勿编造超出张数的编号。\n\n【请结合以上参考图与文字需求做综合分析：理解图中主体、构图、色彩、风格与材质，再与「需求描述」「素材描述」对齐后输出 JSON。】`;

  return [{ type: 'text', text: header }, ...imageParts];
}

export async function messageRowToChatParam(
  store: DataStore,
  userId: string,
  row: MessageRow,
): Promise<ChatCompletionMessageParam> {
  if (row.role === 'assistant') {
    return { role: 'assistant', content: row.content_text };
  }

  const json = row.content_json as { asset_ids?: string[] } | null | undefined;
  const assetIds = json?.asset_ids;
  const content = await buildUserContentWithVision(store, userId, assetIds, row.content_text);

  if (typeof content === 'string') {
    return { role: 'user', content };
  }
  return { role: 'user', content };
}
