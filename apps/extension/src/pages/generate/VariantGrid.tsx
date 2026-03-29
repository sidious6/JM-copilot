// 批量变体结果网格：展示多个变体卡片，支持独立复制/填入
import { useCallback } from 'react';
import type { VariantItem } from '@aigc/shared';
import { MSG_ACTIONS } from '@aigc/shared';
import { useToast } from '@/contexts/ToastContext';

type Lang = 'zh' | 'en';

interface Props {
  baseStyle: string;
  params?: string;
  variants: VariantItem[];
  lang: Lang;
  mode: string;
}

export function VariantGrid({ baseStyle, params, variants, lang, mode }: Props) {
  const { toast } = useToast();

  const handleCopy = useCallback((v: VariantItem) => {
    const r = v[lang];
    const parts = [r.prompt];
    if (r.negative) parts.push(`\n不希望出现：${r.negative}`);
    navigator.clipboard.writeText(parts.join('\n')).then(() => toast('已复制', 'success'));
  }, [lang, toast]);

  const handleFill = useCallback((v: VariantItem) => {
    const r = v[lang];
    chrome.runtime.sendMessage(
      {
        action: MSG_ACTIONS.FILL_PROMPT,
        payload: { mode, prompt: r.prompt, negative: r.negative, params: '' },
      },
      (response) => {
        if (response?.success) {
          toast('已填入即梦', 'success');
        } else {
          navigator.clipboard.writeText(r.prompt).then(() => {
            toast('填入失败，已复制到剪贴板', 'info');
          });
        }
      },
    );
  }, [lang, mode, toast]);

  return (
    <div className="space-y-2">
      {/* 基底风格 */}
      <section className="p-2 bg-gradient-to-br from-blue-50 to-cyan-50 rounded-lg">
        <p className="text-[10px] text-[#0061FF] mb-0.5">基底风格</p>
        <p className="text-xs text-gray-800">{baseStyle}</p>
      </section>

      {/* 参数建议 */}
      {params && (
        <section className="p-2 bg-gradient-to-br from-emerald-50 to-teal-50 rounded-lg">
          <p className="text-[10px] text-emerald-500 mb-0.5">参数建议</p>
          <p className="text-xs text-gray-800">{params}</p>
        </section>
      )}

      {/* 变体网格 */}
      <p className="text-[10px] text-[#64748b] font-medium px-0.5">
        变体 ({variants.length})
      </p>
      <div className="grid grid-cols-1 gap-2">
        {variants.map((v, i) => {
          const r = v[lang];
          return (
            <section
              key={i}
              className="p-2 bg-gradient-to-br from-violet-50 to-indigo-50 rounded-lg border border-violet-100/60"
            >
              <div className="flex items-center gap-1.5 mb-1">
                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#0061FF]/10 text-[#0061FF] text-[8px] font-bold">
                  {i + 1}
                </span>
                <span className="text-[10px] font-medium text-[#0061FF]">{v.label}</span>
              </div>
              <p className="text-xs text-gray-800 whitespace-pre-wrap leading-relaxed mb-1.5">
                {r.prompt}
              </p>
              {r.negative && (
                <p className="text-[10px] text-pink-600 mb-1.5">
                  <span className="font-medium">不希望出现：</span>{r.negative}
                </p>
              )}
              <div className="flex gap-1">
                <button
                  onClick={() => handleFill(v)}
                  className="px-2 py-0.5 text-[10px] text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded hover:shadow-sm transition-all"
                >
                  填入即梦
                </button>
                <button
                  onClick={() => handleCopy(v)}
                  className="px-2 py-0.5 text-[10px] text-[#0061FF] border border-[#0061FF]/20 rounded hover:bg-blue-50"
                >
                  复制
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
