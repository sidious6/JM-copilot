import crypto from 'crypto';
import type { DataStore } from '../store/types.js';

const MAX_BYTES = 30 * 1024 * 1024;

/**
 * 将远程图片（如方舟 CDN 临时 URL）拉取后写入与用户上传相同的 assets 存储，返回本服务可长期访问的 URL。
 */
export async function persistRemoteImageAsAsset(
  store: DataStore,
  userId: string,
  sourceUrl: string,
): Promise<{ assetId: string; url: string }> {
  const upstream = await fetch(sourceUrl, {
    redirect: 'follow',
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; PromptCopilot-AssetImport/1)',
      Accept: 'image/*,*/*;q=0.8',
    },
  });

  if (!upstream.ok) {
    throw new Error(`FETCH_SOURCE_${upstream.status}`);
  }

  const buf = Buffer.from(await upstream.arrayBuffer());
  if (buf.length > MAX_BYTES) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  const rawCt = upstream.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg';
  if (!rawCt.startsWith('image/')) {
    throw new Error('NOT_IMAGE');
  }

  const mime = rawCt === 'image/jpg' ? 'image/jpeg' : rawCt;
  const ext = mime.includes('png')
    ? 'png'
    : mime.includes('webp')
      ? 'webp'
      : mime.includes('gif')
        ? 'gif'
        : 'jpg';

  const assetId = crypto.randomUUID();
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const storagePath = `user/${userId}/${year}/${month}/${assetId}.${ext}`;
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');

  await store.uploadAssetFile(storagePath, buf, mime);
  const url = await store.getAssetFileUrl(storagePath);
  if (!url) {
    throw new Error('ASSET_URL_FAILED');
  }

  await store.createAsset({
    id: assetId,
    user_id: userId,
    storage_path: storagePath,
    mime,
    size_bytes: buf.length,
    sha256,
    width: null,
    height: null,
    created_at: now.toISOString(),
  });

  return { assetId, url };
}
