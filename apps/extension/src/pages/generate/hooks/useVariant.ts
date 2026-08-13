/**
 * 变体模式状态和生成逻辑 hook
 */

import { useState, useCallback } from 'react';
import { MSG_ACTIONS } from '@aigc/shared';
import type { PageContext, VariantItem } from '@aigc/shared';
import { startVariantGeneration } from '@/lib/api';
import type { AssetItem } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

export function useVariant(assets: AssetItem[]) {
  const { toast } = useToast();
  const [variantLoading, setVariantLoading] = useState(false);
  const [variantStreamText, setVariantStreamText] = useState('');
  const [variantResult, setVariantResult] = useState<{ baseStyle: string; params?: string; variants: VariantItem[] } | null>(null);
  const [pageContext, setPageContext] = useState<PageContext | null>(null);

  const handleVariantGenerate = useCallback((baseDescription: string, labels: string[]) => {
    setVariantLoading(true);
    setVariantStreamText('');
    setVariantResult(null);

    chrome.runtime.sendMessage(
      { action: MSG_ACTIONS.READ_PAGE_CONTEXT },
      (response) => {
        const ctx = response?.success ? response.context : pageContext;
        if (ctx) setPageContext(ctx);

        startVariantGeneration(
          baseDescription,
          labels,
          assets.map(a => a.id),
          (event) => {
            if (event.type === 'message.delta') {
              setVariantStreamText(prev => prev + event.delta);
            } else if (event.type === 'message.end') {
              const r = event.result;
              if (r?.zh?.variants) {
                setVariantResult({
                  baseStyle: r.zh.prompt,
                  params: r.zh.params || undefined,
                  variants: r.zh.variants,
                });
              }
              setVariantStreamText('');
              setVariantLoading(false);
            } else if (event.type === 'error') {
              toast(event.message || '生成失败', 'error');
              setVariantLoading(false);
            }
          },
          () => setVariantLoading(false),
          (err) => { toast(err || '网络错误', 'error'); setVariantLoading(false); },
          ctx as Record<string, string | undefined> | undefined,
        );
      },
    );
  }, [pageContext, toast, assets]);

  const resetVariant = useCallback(() => {
    setVariantResult(null);
    setVariantStreamText('');
  }, []);

  return {
    variantLoading,
    variantStreamText,
    variantResult,
    pageContext,
    setPageContext,
    handleVariantGenerate,
    resetVariant,
  };
}
