/**
 * 填入即梦逻辑 hook
 */

import { useCallback } from 'react';
import { MSG_ACTIONS } from '@aigc/shared';
import type { BilingualResult } from '@aigc/shared';
import {
  appendNegativeParamsForCopy,
  buildJimengPromptAndImageUrls,
  encodeImagePayloadForMessaging,
  fetchJimengReferenceBuffers,
} from '@/lib/jimeng-fill';
import { resolveJimengTabId, sendMessageToJimengTab } from '@/lib/jimeng-tab';
import { getAuthHeadersForImageFetch } from '@/lib/api';
import type { AssetItem, MessageItem } from '@/lib/api';
import { getCopilotBackendUrlSync } from '@/lib/config';
import { useToast } from '@/contexts/ToastContext';
import { useLanguage } from '@/contexts/LanguageContext';

export function useJimengFill(
  mode: string,
  messages: MessageItem[],
  assets: AssetItem[],
  shotImageUrls: Record<string, string>,
  shotImageAssetIds: Record<string, string>,
) {
  const { toast } = useToast();
  const { lang } = useLanguage();

  const prepareJimengPayload = useCallback(
    async (result: BilingualResult, assistantMessageId: string) => {
      const built = await buildJimengPromptAndImageUrls({
        result, lang, assistantMessageId, mode, messages, assets, shotImageUrls, shotImageAssetIds,
      });
      return { fullPrompt: built.fullPrompt, referenceImageItems: built.referenceImageItems, r: built.r };
    },
    [lang, mode, messages, assets, shotImageUrls, shotImageAssetIds],
  );

  const handleCopyMessage = useCallback(
    async (result: BilingualResult, assistantMessageId: string) => {
      try {
        const { fullPrompt, r } = await prepareJimengPayload(result, assistantMessageId);
        const isZh = lang === 'zh';
        const text = appendNegativeParamsForCopy(fullPrompt, r, isZh);
        await navigator.clipboard.writeText(text);
        toast('已复制', 'success');
      } catch {
        toast('复制失败', 'error');
      }
    },
    [lang, toast, prepareJimengPayload],
  );

  const handleFillMessage = useCallback(
    async (result: BilingualResult, assistantMessageId: string) => {
      const { fullPrompt, referenceImageItems, r } = await prepareJimengPayload(result, assistantMessageId);
      const isZh = lang === 'zh';

      const tabId = await resolveJimengTabId();
      if (!tabId) {
        toast(lang === 'zh' ? '请先打开即梦创作页（jimeng.jianying.com）' : 'Open the Jimeng tab first', 'error');
        return;
      }

      const doFillPrompt = () => {
        void sendMessageToJimengTab(tabId, {
          action: MSG_ACTIONS.FILL_PROMPT,
          payload: { mode, prompt: fullPrompt, negative: r.negative, params: r.params },
        })
          .then((response) => {
            const ok = (response as { success?: boolean })?.success;
            if (ok) {
              toast('已填入即梦', 'success');
            } else {
              const fallback = appendNegativeParamsForCopy(fullPrompt, r, isZh);
              navigator.clipboard.writeText(fallback).then(() => {
                toast('填入失败，已复制到剪贴板，请手动粘贴到即梦输入框', 'info');
              });
            }
          })
          .catch(() => {
            const fallback = appendNegativeParamsForCopy(fullPrompt, r, isZh);
            navigator.clipboard.writeText(fallback).then(() => {
              toast('填入失败，已复制到剪贴板，请手动粘贴到即梦输入框', 'info');
            });
          });
      };

      if (referenceImageItems.length === 0) {
        doFillPrompt();
        return;
      }

      const apiBase = getCopilotBackendUrlSync();
      try {
        const fetch_headers = await getAuthHeadersForImageFetch();
        const buffers = await fetchJimengReferenceBuffers(referenceImageItems, apiBase, fetch_headers);
        const inj = (await sendMessageToJimengTab(tabId, {
          action: MSG_ACTIONS.INJECT_REFERENCE_BLOBS,
          payload: { encoding: 'base64' as const, items: encodeImagePayloadForMessaging(buffers) },
        })) as { success?: boolean; error?: string };
        if (!inj?.success) {
          if (inj?.error === 'REFERENCE_INPUT_NOT_FOUND') {
            toast('未找到即梦参考图区域，仅填入文字', 'info');
          } else if (inj?.error) {
            toast(
              lang === 'zh'
                ? `参考图注入失败：${inj.error}（将仅填入文字）`
                : `Reference inject failed: ${inj.error} (text only)`,
              'info',
            );
          }
        }
        setTimeout(doFillPrompt, inj?.success ? 400 : 0);
      } catch (e) {
        toast(
          lang === 'zh'
            ? `参考图拉取失败：${e instanceof Error ? e.message : String(e)}（将仅填入文字）`
            : `Fetch failed: ${e instanceof Error ? e.message : String(e)}`,
          'info',
        );
        setTimeout(doFillPrompt, 0);
      }
    },
    [lang, mode, toast, prepareJimengPayload],
  );

  return { handleCopyMessage, handleFillMessage };
}
