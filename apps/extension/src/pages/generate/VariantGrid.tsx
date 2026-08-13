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
      <section className="p-3 rounded-[var(--radius-sm)]" style={{ backgroundColor: 'var(--accent-subtle)' }}>
        <p className="text-[10px] font-semibold mb-1 tracking-wide uppercase" style={{ color: 'var(--accent-text)', fontFamily: 'var(--font-display)' }}>基底风格</p>
        <p className="text-[12px] whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text-primary)' }}>{baseStyle}</p>
      </section>

      {/* 参数建议 */}
      {params && (
        <section className="p-3 rounded-[var(--radius-sm)]" style={{ backgroundColor: 'var(--sage-subtle)' }}>
          <p className="text-[10px] font-semibold mb-1 tracking-wide uppercase" style={{ color: 'var(--sage)', fontFamily: 'var(--font-display)' }}>参数建议</p>
          <p className="text-[12px] whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text-primary)' }}>{params}</p>
        </section>
      )}

      {/* 变体网格 */}
      <p className="text-[10px] font-semibold px-0.5 tracking-wide" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>
        变体 ({variants.length})
      </p>
      <div className="grid grid-cols-1 gap-2">
        {variants.map((v, i) => {
          const r = v[lang];
          return (
            <section
              key={i}
              className="p-2.5 rounded-[var(--radius-sm)] stagger-child"
              style={{ backgroundColor: 'var(--violet-subtle)', border: '1px solid var(--border)', animationDelay: `${i * 50}ms` }}
            >
              <div className="flex items-center gap-2 mb-1">
                <span
                  className="inline-flex items-center justify-center w-5 h-5 rounded-full text-[9px] font-bold"
                  style={{ backgroundColor: 'var(--violet)', color: 'var(--text-inverse)' }}
                >
                  {i + 1}
                </span>
                <span className="text-[10px] font-semibold" style={{ color: 'var(--violet-text)', fontFamily: 'var(--font-display)' }}>{v.label}</span>
              </div>
              <p className="text-[12px] whitespace-pre-wrap leading-relaxed mb-1.5" style={{ color: 'var(--text-primary)' }}>
                {r.prompt}
              </p>
              {r.negative && (
                <p className="text-[10px] mb-1.5" style={{ color: 'var(--rose)' }}>
                  <span className="font-medium">不希望出现：</span>{r.negative}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => handleFill(v)}
                  className="btn-gradient px-3 py-1 text-[10px] rounded-[var(--radius-sm)]"
                >
                  填入即梦
                </button>
                <button
                  onClick={() => handleCopy(v)}
                  className="px-3 py-1 text-[10px] font-medium rounded-[var(--radius-sm)]"
                  style={{ color: 'var(--accent-text)', border: '1px solid var(--border)' }}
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
