/**
 * 分镜图片生成 hook
 */

import { useState, useCallback } from 'react';
import type { BilingualResult, ShotItem } from '@aigc/shared';
import { generateStoryboardImage, patchMessageShotImages } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';
import { useLanguage } from '@/contexts/LanguageContext';

export function shotPreviewKey(messageId: string, shotNo: number): string {
  return `${messageId}-${shotNo}`;
}

export function useShotImages(
  conversationId: string | null,
  mergeAssistantShotImage: (messageId: string, shotNo: number, imageUrl: string, assetId?: string | null) => void,
) {
  const { toast } = useToast();
  const { lang } = useLanguage();
  const [shotImageLoading, setShotImageLoading] = useState<Record<string, boolean>>({});

  const handleGenerateShotImage = useCallback(
    async (result: BilingualResult, messageId: string, shot: ShotItem) => {
      const key = shotPreviewKey(messageId, shot.shot);
      setShotImageLoading((p) => ({ ...p, [key]: true }));
      try {
        const { image_url, asset_id } = await generateStoryboardImage({
          shot,
          lang,
          overall_prompt: result[lang].prompt,
        });
        const cid = conversationId;
        if (cid) {
          await patchMessageShotImages(cid, messageId, {
            shot_image_urls: { [String(shot.shot)]: image_url },
            shot_image_asset_ids: asset_id ? { [String(shot.shot)]: asset_id } : undefined,
          });
        }
        mergeAssistantShotImage(messageId, shot.shot, image_url, asset_id);
        toast(lang === 'zh' ? '分镜图已生成' : 'Keyframe generated', 'success');
      } catch (e) {
        toast(e instanceof Error ? e.message : '生成失败', 'error');
      } finally {
        setShotImageLoading((p) => ({ ...p, [key]: false }));
      }
    },
    [lang, toast, conversationId, mergeAssistantShotImage],
  );

  return { shotImageLoading, handleGenerateShotImage };
}
