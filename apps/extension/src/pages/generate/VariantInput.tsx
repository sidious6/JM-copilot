// 批量变体模式输入区：基底描述 + 变体标签列表
import { useState, useCallback } from 'react';

interface Props {
  disabled: boolean;
  onGenerate: (baseDescription: string, variantLabels: string[]) => void;
}

export function VariantInput({ disabled, onGenerate }: Props) {
  const [baseDescription, setBaseDescription] = useState('');
  const [variantLabels, setVariantLabels] = useState<string[]>(['', '']);

  const addLabel = useCallback(() => {
    if (variantLabels.length < 10) setVariantLabels(prev => [...prev, '']);
  }, [variantLabels.length]);

  const removeLabel = useCallback((index: number) => {
    setVariantLabels(prev => prev.filter((_, i) => i !== index));
  }, []);

  const updateLabel = useCallback((index: number, value: string) => {
    setVariantLabels(prev => prev.map((v, i) => (i === index ? value : v)));
  }, []);

  const handleGenerate = useCallback(() => {
    const validLabels = variantLabels.map(l => l.trim()).filter(Boolean);
    if (!baseDescription.trim() || validLabels.length === 0) return;
    onGenerate(baseDescription.trim(), validLabels);
  }, [baseDescription, variantLabels, onGenerate]);

  const validCount = variantLabels.filter(l => l.trim()).length;
  const canGenerate = !!baseDescription.trim() && validCount > 0 && !disabled;

  return (
    <div className="space-y-3">
      <textarea
        placeholder="基底描述（必填）：描述统一的画风、色调、构图、质感等..."
        value={baseDescription}
        onChange={(e) => setBaseDescription(e.target.value)}
        disabled={disabled}
        rows={3}
        className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF] transition-all"
      />

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <p className="text-xs text-[#64748b]">变体标签（每行一个，最多 10 个）</p>
          <button
            onClick={addLabel}
            disabled={disabled || variantLabels.length >= 10}
            className="text-[10px] text-[#0061FF] hover:underline disabled:opacity-40"
          >
            + 添加
          </button>
        </div>
        {variantLabels.map((label, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#94a3b8] w-4 shrink-0">{i + 1}</span>
            <input
              value={label}
              onChange={(e) => updateLabel(i, e.target.value)}
              disabled={disabled}
              placeholder={`变体 ${i + 1}（如：温和细腻、冷峻霸气...）`}
              className="flex-1 px-2.5 py-1.5 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF] transition-all"
            />
            {variantLabels.length > 2 && (
              <button
                onClick={() => removeLabel(i)}
                disabled={disabled}
                className="text-[10px] text-red-400 hover:text-red-600 disabled:opacity-40 px-1"
              >
                x
              </button>
            )}
          </div>
        ))}
      </div>

      <button
        onClick={handleGenerate}
        disabled={!canGenerate}
        className="w-full py-2 text-sm font-medium text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded-xl hover:shadow-md hover:scale-[1.02] active:scale-100 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
      >
        {disabled ? '生成中...' : `生成 ${validCount} 个变体`}
      </button>
    </div>
  );
}
