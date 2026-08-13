// 批量变体模式输入区：基底描述 + 参考图上传 + 变体标签列表
import { useState, useCallback, useRef } from 'react';
import type { AssetItem } from '@/lib/api';

interface Props {
  disabled: boolean;
  assets: AssetItem[];
  assetPreviewUrls: Record<string, string>;
  uploading: boolean;
  onUploadFiles: (files: FileList | File[]) => void;
  onRemoveAsset: (id: string) => void;
  onGenerate: (baseDescription: string, variantLabels: string[]) => void;
}

export function VariantInput({
  disabled,
  assets,
  assetPreviewUrls,
  uploading,
  onUploadFiles,
  onRemoveAsset,
  onGenerate,
}: Props) {
  const [baseDescription, setBaseDescription] = useState('');
  const [variantLabels, setVariantLabels] = useState<string[]>(['', '']);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length > 0) onUploadFiles(e.dataTransfer.files);
  }, [onUploadFiles]);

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
        className="w-full px-4 py-3 text-[13px] rounded-[var(--radius-md)] resize-none placeholder:text-[var(--text-tertiary)] leading-relaxed"
        style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
      />

      {/* 参考图上传 */}
      <div className="space-y-2">
        {assets.length > 0 && (
          <div className="flex gap-2 flex-wrap">
            {assets.map((a) => (
              <div key={a.id} className="relative w-16 h-16 rounded-[var(--radius-sm)] overflow-hidden group" style={{ border: '1px solid var(--border)' }}>
                {assetPreviewUrls[a.id] || a.url ? (
                  <img
                    src={assetPreviewUrls[a.id] ?? a.url ?? ''}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs" style={{ backgroundColor: 'var(--surface-sunken)', color: 'var(--text-tertiary)' }}>IMG</div>
                )}
                <button
                  onClick={() => onRemoveAsset(a.id)}
                  className="absolute top-0 right-0 w-4 h-4 text-[8px] rounded-bl opacity-0 group-hover:opacity-100 transition-opacity"
                  style={{ backgroundColor: 'var(--rose)', color: 'var(--text-inverse)' }}
                >
                  X
                </button>
              </div>
            ))}
          </div>
        )}
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className="w-full py-4 border-2 border-dashed rounded-[var(--radius-md)] text-center cursor-pointer transition-all duration-200"
          style={{
            borderColor: dragOver ? 'var(--accent)' : 'var(--border)',
            backgroundColor: dragOver ? 'var(--accent-subtle)' : 'transparent',
          }}
        >
          <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
            {uploading ? '上传中...' : '拖拽或点击上传参考图（选填）'}
          </p>
          <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-tertiary)', opacity: 0.7 }}>支持 JPG/PNG/WebP/GIF，最大 10MB</p>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) onUploadFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>变体标签（每行一个，最多 10 个）</p>
          <button
            onClick={addLabel}
            disabled={disabled || variantLabels.length >= 10}
            className="text-[10px] font-medium disabled:opacity-40"
            style={{ color: 'var(--accent-text)' }}
          >
            + 添加
          </button>
        </div>
        {variantLabels.map((label, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <span className="text-[10px] w-4 shrink-0" style={{ color: 'var(--text-tertiary)' }}>{i + 1}</span>
            <input
              value={label}
              onChange={(e) => updateLabel(i, e.target.value)}
              disabled={disabled}
              placeholder={`变体 ${i + 1}（如：温和细腻、冷峻霸气...）`}
              className="flex-1 px-3 py-1.5 text-[13px] rounded-[var(--radius-sm)] placeholder:text-[var(--text-tertiary)]"
              style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
            />
            {variantLabels.length > 2 && (
              <button
                onClick={() => removeLabel(i)}
                disabled={disabled}
                className="text-[10px] px-1 disabled:opacity-40"
                style={{ color: 'var(--rose)' }}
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
        className="btn-gradient w-full py-2.5 text-[13px] rounded-[var(--radius-md)] disabled:opacity-40 disabled:cursor-not-allowed"
        style={{ fontFamily: 'var(--font-display)' }}
      >
        {disabled ? '生成中...' : `生成 ${validCount} 个变体`}
      </button>
    </div>
  );
}
