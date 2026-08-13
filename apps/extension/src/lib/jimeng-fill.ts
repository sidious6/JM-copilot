import type { BilingualResult, ShotItem } from '@aigc/shared';
import type { AssetItem, MessageItem } from '@/lib/api';
import { getAssetUrl } from '@/lib/api';
import { resolveAssetPublicUrl } from '@/lib/config';
import { buildKeyframeAtIndexByShot, formatStoryboardShotsBlock } from '@/lib/storyboard-text';

export type JimengReferenceImageItem = { assetId?: string; fallbackUrl: string };

export function appendNegativeParamsForCopy(
  base: string,
  r: BilingualResult['zh'],
  isZh: boolean,
): string {
  let t = base;
  if (r.negative) t += `\n${isZh ? '不希望出现：' : 'Negative:'} ${r.negative}`;
  if (r.params) t += `\n${isZh ? '参数建议：' : 'Params:'} ${r.params}`;
  return t;
}

export async function collectUserReferenceItems(
  mode: string,
  assistantMessageId: string,
  messages: MessageItem[],
  assets: AssetItem[],
): Promise<JimengReferenceImageItem[]> {
  const idx = messages.findIndex((m) => m.id === assistantMessageId);
  if (idx > 0) {
    for (let j = idx - 1; j >= 0; j--) {
      const m = messages[j];
      if (m.role !== 'user') continue;
      const ids = m.role === 'user' ? m.content_json?.asset_ids : undefined;
      if (ids?.length) {
        const out: JimengReferenceImageItem[] = [];
        for (const id of ids) {
          let url: string | null = null;
          try {
            url = await getAssetUrl(id);
          } catch {
            /* fallbackUrl may be empty; SW 仍可用 /v1/assets/:id/file */
          }
          out.push({
            assetId: id,
            fallbackUrl: resolveAssetPublicUrl(url) ?? url ?? '',
          });
        }
        return out;
      }
      break;
    }
  }
  const lastAsst = [...messages].reverse().find((x) => x.role === 'assistant');
  if (lastAsst?.id === assistantMessageId && assets.length > 0) {
    return assets.map((a) => ({
      assetId: a.id,
      fallbackUrl: resolveAssetPublicUrl(a.url) ?? a.url ?? '',
    }));
  }
  return [];
}

export async function collectOrderedShotImageItems(
  messageId: string,
  shots: ShotItem[] | undefined,
  shotImageUrls: Record<string, string>,
  shotImageAssetIds: Record<string, string>,
): Promise<{ items: JimengReferenceImageItem[]; shotOrder: number[] }> {
  if (!shots?.length) return { items: [], shotOrder: [] };
  const sorted = [...shots].sort((a, b) => a.shot - b.shot);
  const items: JimengReferenceImageItem[] = [];
  const shotOrder: number[] = [];
  for (const s of sorted) {
    const key = `${messageId}-${s.shot}`;
    const aid = shotImageAssetIds[key];
    let fallbackUrl = '';
    if (aid) {
      try {
        const u = await getAssetUrl(aid);
        fallbackUrl = resolveAssetPublicUrl(u) ?? u ?? '';
      } catch {
        /* rely on assetId + /file */
      }
    }
    if (!fallbackUrl) {
      const u = shotImageUrls[key];
      if (u) fallbackUrl = resolveAssetPublicUrl(u) ?? u;
    }
    if (aid || fallbackUrl) {
      items.push({ assetId: aid || undefined, fallbackUrl });
      shotOrder.push(s.shot);
    }
  }
  return { items, shotOrder };
}

export async function buildJimengPromptAndImageUrls(args: {
  result: BilingualResult;
  lang: 'zh' | 'en';
  assistantMessageId: string;
  mode: string;
  messages: MessageItem[];
  assets: AssetItem[];
  shotImageUrls: Record<string, string>;
  shotImageAssetIds: Record<string, string>;
}): Promise<{
  fullPrompt: string;
  referenceImageItems: JimengReferenceImageItem[];
  r: BilingualResult['zh'];
}> {
  const {
    result,
    lang,
    assistantMessageId,
    mode,
    messages,
    assets,
    shotImageUrls,
    shotImageAssetIds,
  } = args;
  const r = result[lang];
  const isZh = lang === 'zh';
  let body = r.prompt;
  const userItems = await collectUserReferenceItems(mode, assistantMessageId, messages, assets);
  const { items: shotItems, shotOrder } = await collectOrderedShotImageItems(
    assistantMessageId,
    r.shots,
    shotImageUrls,
    shotImageAssetIds,
  );
  const referenceImageItems = [...userItems, ...shotItems];
  const atIndexByShot = buildKeyframeAtIndexByShot(userItems.length, shotOrder);
  if (r.shots && r.shots.length > 0) {
    body += `\n\n${formatStoryboardShotsBlock(r.shots, isZh, atIndexByShot)}`;
  }
  return { fullPrompt: body, referenceImageItems, r };
}

/** 在侧栏（非 Service Worker）拉取图片，避免 SW 选错 activeTab 且便于携带鉴权头 */
export async function fetchJimengReferenceBuffers(
  referenceImageItems: JimengReferenceImageItem[],
  apiBase: string,
  fetchHeaders: Record<string, string>,
): Promise<Array<{ buf: ArrayBuffer; type: string }>> {
  const base = apiBase.replace(/\/$/, '');
  const hdrs = { ...fetchHeaders };
  delete hdrs['Content-Type'];

  return Promise.all(
    referenceImageItems.map(async (row) => {
      let res: Response;
      if (row.assetId) {
        res = await fetch(`${base}/v1/assets/${encodeURIComponent(row.assetId)}/file`, {
          credentials: 'omit',
          headers: hdrs,
        });
        if (!res.ok && row.fallbackUrl) {
          res = await fetch(`${base}/v1/image-proxy?url=${encodeURIComponent(row.fallbackUrl)}`, {
            credentials: 'omit',
            headers: hdrs,
          });
        }
      } else if (row.fallbackUrl) {
        res = await fetch(`${base}/v1/image-proxy?url=${encodeURIComponent(row.fallbackUrl)}`, {
          credentials: 'omit',
          headers: hdrs,
        });
      } else {
        throw new Error('NO_URL');
      }
      if (!res.ok) {
        const t = await res.text().catch(() => '');
        throw new Error(`FETCH_${res.status}${t ? `:${t.slice(0, 80)}` : ''}`);
      }
      const blob = await res.blob();
      const buf = await blob.arrayBuffer();
      if (buf.byteLength === 0) throw new Error('EMPTY_IMAGE');
      const type = blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
      return { buf, type };
    }),
  );
}

/** 侧栏 → content script 用 base64 传图（避免 ArrayBuffer 经消息克隆异常） */
function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk) as unknown as number[]);
  }
  return btoa(binary);
}

export type JimengInjectB64Item = { b64: string; type: string };

export function encodeImagePayloadForMessaging(
  items: Array<{ buf: ArrayBuffer; type: string }>,
): JimengInjectB64Item[] {
  return items.map(({ buf, type }) => ({
    b64: arrayBufferToBase64(buf.byteLength ? buf.slice(0) : buf),
    type,
  }));
}
