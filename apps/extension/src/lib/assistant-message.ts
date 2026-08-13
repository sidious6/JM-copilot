import type { AssistantContentJson } from '@aigc/shared';
import type { MessageItem } from '@/lib/api';

export function shotImageUrlMapFromMessages(messages: MessageItem[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const m of messages) {
    if (m.role !== 'assistant' || !m.content_json) continue;
    const j = m.content_json as AssistantContentJson;
    if (!j.shot_image_urls) continue;
    for (const [shotNo, url] of Object.entries(j.shot_image_urls)) {
      map[`${m.id}-${shotNo}`] = url;
    }
  }
  return map;
}

export function shotImageAssetIdsFromMessages(messages: MessageItem[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const m of messages) {
    if (m.role !== 'assistant' || !m.content_json) continue;
    const j = m.content_json as AssistantContentJson;
    if (!j.shot_image_asset_ids) continue;
    for (const [shotNo, id] of Object.entries(j.shot_image_asset_ids)) {
      map[`${m.id}-${shotNo}`] = id;
    }
  }
  return map;
}

export function mergeAssistantShotImageIntoMessages(
  messages: MessageItem[],
  messageId: string,
  shotNo: number,
  imageUrl: string,
  assetId?: string | null,
): MessageItem[] {
  return messages.map((m) => {
    if (m.id !== messageId || m.role !== 'assistant') return m;
    const cj = (m.content_json || {}) as AssistantContentJson;
    const next: AssistantContentJson = {
      ...cj,
      shot_image_urls: {
        ...(cj.shot_image_urls || {}),
        [String(shotNo)]: imageUrl,
      },
    };
    if (assetId) {
      next.shot_image_asset_ids = {
        ...(cj.shot_image_asset_ids || {}),
        [String(shotNo)]: assetId,
      };
    }
    return {
      ...m,
      content_json: next,
    };
  });
}
