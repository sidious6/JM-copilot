import { useState, useEffect } from 'react';
import { getAssetUrl } from '@/lib/api';
import { resolveAssetPublicUrl } from '@/lib/config';

type Props = {
  /** 有则优先请求 GET /v1/assets/:id/url（云端签名会刷新） */
  assetId?: string | null;
  /** 无 assetId 或拉取失败时的备用（多为相对路径） */
  urlFallback?: string | null;
  className?: string;
};

export function ShotPreviewImage({ assetId, urlFallback, className }: Props) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (assetId) {
        try {
          const u = await getAssetUrl(assetId);
          if (!cancelled && u) {
            setSrc(u);
            return;
          }
        } catch {
          /* fall through */
        }
      }
      if (urlFallback) {
        const abs = resolveAssetPublicUrl(urlFallback) ?? urlFallback;
        if (!cancelled) setSrc(abs);
      } else {
        if (!cancelled) setSrc(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [assetId, urlFallback]);

  if (!src) return null;

  return (
    <img
      src={src}
      alt=""
      className={className}
      onError={() => {
        if (urlFallback && assetId) {
          setSrc(resolveAssetPublicUrl(urlFallback) ?? urlFallback);
        }
      }}
    />
  );
}
