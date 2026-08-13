/**
 * 资产上传、拖拽、预览 URL 管理 hook
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { uploadAsset, deleteAsset, getAssetUrl } from '@/lib/api';
import type { AssetItem, MessageItem } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

export function useAssets(messages: MessageItem[]) {
  const { toast } = useToast();
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [assetPreviewUrls, setAssetPreviewUrls] = useState<Record<string, string>>({});
  const [messageAssetUrls, setMessageAssetUrls] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const needFetch: string[] = [];
    for (const m of messages) {
      if (m.role !== 'user') continue;
      const j = m.content_json as { asset_ids?: string[] } | null;
      const ids = j?.asset_ids;
      if (!ids?.length) continue;
      for (const aid of ids) {
        if (assetPreviewUrls[aid] || messageAssetUrls[aid]) continue;
        needFetch.push(aid);
      }
    }
    if (needFetch.length === 0) return;
    let cancelled = false;
    Promise.all(
      needFetch.map(async (aid) => {
        const url = await getAssetUrl(aid).catch(() => null);
        return [aid, url] as const;
      }),
    ).then((pairs) => {
      if (cancelled) return;
      setMessageAssetUrls((prev) => {
        const next = { ...prev };
        for (const [aid, url] of pairs) {
          if (url) next[aid] = url;
        }
        return next;
      });
    });
    return () => { cancelled = true; };
  }, [messages, assetPreviewUrls, messageAssetUrls]);

  const handleUploadFiles = useCallback(async (files: FileList | File[]) => {
    const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArr.length === 0) return;
    setUploading(true);
    try {
      const pairs = await Promise.all(
        fileArr.map(async (f) => {
          const item = await uploadAsset(f);
          const preview = URL.createObjectURL(f);
          return { item, preview };
        }),
      );
      setAssets((prev) => [...prev, ...pairs.map((p) => p.item)]);
      setAssetPreviewUrls((prev) => {
        const next = { ...prev };
        for (const p of pairs) next[p.item.id] = p.preview;
        return next;
      });
      toast(`已上传 ${pairs.length} 张参考图`, 'success');
    } catch {
      toast('上传失败', 'error');
    } finally {
      setUploading(false);
    }
  }, [toast]);

  const handleRemoveAsset = useCallback(async (id: string) => {
    try {
      await deleteAsset(id);
      setAssets((prev) => prev.filter((a) => a.id !== id));
      setAssetPreviewUrls((prev) => {
        const u = prev[id];
        if (u) URL.revokeObjectURL(u);
        const { [id]: _, ...rest } = prev;
        return rest;
      });
    } catch {
      toast('删除失败', 'error');
    }
  }, [toast]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length > 0) {
      handleUploadFiles(e.dataTransfer.files);
    }
  }, [handleUploadFiles]);

  const resetAssets = useCallback(() => {
    setMessageAssetUrls({});
  }, []);

  return {
    assets,
    assetPreviewUrls,
    messageAssetUrls,
    uploading,
    dragOver,
    setDragOver,
    fileInputRef,
    handleUploadFiles,
    handleRemoveAsset,
    handleDrop,
    resetAssets,
  };
}
