import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { MODE_LABELS, GENERATION_MODES, getModeLabel } from '@aigc/shared';
import type { GenerationMode } from '@aigc/shared';
import { fetchPresets, createPreset, deletePreset } from '@/lib/api';
import type { PresetItem } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

export function PresetsPage() {
  const { toast } = useToast();
  const navigate = useNavigate();

  const [presets, setPresets] = useState<PresetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [formName, setFormName] = useState('');
  const [formMode, setFormMode] = useState<GenerationMode>('image');
  const [formPrompt, setFormPrompt] = useState('');
  const [formAsset, setFormAsset] = useState('');
  const [saving, setSaving] = useState(false);

  const loadPresets = useCallback(async (offset = 0) => {
    try {
      const res = await fetchPresets(50, offset);
      if (offset === 0) {
        setPresets(res.presets);
      } else {
        setPresets((prev) => [...prev, ...res.presets]);
      }
      setHasMore(res.has_more);
    } catch {
      toast('加载预设失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => { loadPresets(); }, [loadPresets]);

  const handleSave = useCallback(async () => {
    if (!formName.trim()) {
      toast('请输入预设名称', 'error');
      return;
    }
    setSaving(true);
    try {
      await createPreset(formName.trim(), formMode, {
        prompt_brief: formPrompt.trim() || undefined,
        asset_text: formAsset.trim() || undefined,
      });
      toast('预设已保存', 'success');
      setShowForm(false);
      setFormName('');
      setFormPrompt('');
      setFormAsset('');
      loadPresets();
    } catch {
      toast('保存失败', 'error');
    } finally {
      setSaving(false);
    }
  }, [formName, formMode, formPrompt, formAsset, toast, loadPresets]);

  const handleDelete = useCallback(async (id: string) => {
    try {
      await deletePreset(id);
      setPresets((prev) => prev.filter((p) => p.id !== id));
      toast('已删除', 'success');
    } catch {
      toast('删除失败', 'error');
    }
  }, [toast]);

  const handleApply = useCallback((preset: PresetItem) => {
    chrome.storage.local.set({
      apply_preset: {
        mode: preset.mode,
        prompt_brief: preset.controls_json.prompt_brief ?? '',
        asset_text: preset.controls_json.asset_text ?? '',
      },
    }, () => {
      navigate('/');
      toast('已应用预设', 'success');
    });
  }, [navigate, toast]);

  return (
    <div className="flex flex-col h-full">
      {/* Top bar */}
      <div className="flex items-center justify-between p-3">
        <h2 className="text-[15px] font-bold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}>预设</h2>
        <button
          onClick={() => setShowForm(!showForm)}
          className="px-3 py-1.5 text-[11px] font-semibold rounded-[var(--radius-sm)]"
          style={{ color: 'var(--accent-text)', border: '1px solid var(--border)', fontFamily: 'var(--font-display)' }}
        >
          {showForm ? '取消' : '新建预设'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* New preset form */}
        {showForm && (
          <div
            className="p-3 rounded-[var(--radius-md)] space-y-2 animate-scale-in"
            style={{ backgroundColor: 'var(--surface-overlay)', border: '1px solid var(--border)' }}
          >
            <input
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="预设名称"
              className="w-full px-3 py-2 text-[13px] rounded-[var(--radius-sm)] placeholder:text-[var(--text-tertiary)]"
              style={{ backgroundColor: 'var(--surface-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
            />
            <div className="flex gap-1">
              {GENERATION_MODES.map((m) => (
                <button
                  key={m}
                  onClick={() => setFormMode(m)}
                  className="flex-1 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
                  style={{
                    background: formMode === m ? 'var(--theme-gradient)' : 'var(--surface-raised)',
                    color: formMode === m ? '#fff' : 'var(--text-secondary)',
                    border: formMode === m ? 'none' : '1px solid var(--border)',
                    fontFamily: 'var(--font-display)',
                  }}
                >
                  {MODE_LABELS[m].zh}
                </button>
              ))}
            </div>
            <textarea
              value={formPrompt}
              onChange={(e) => setFormPrompt(e.target.value)}
              placeholder="需求描述（选填）"
              rows={2}
              className="w-full px-3 py-2 text-[13px] rounded-[var(--radius-sm)] resize-none placeholder:text-[var(--text-tertiary)]"
              style={{ backgroundColor: 'var(--surface-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
            />
            <textarea
              value={formAsset}
              onChange={(e) => setFormAsset(e.target.value)}
              placeholder="素材描述（选填）"
              rows={2}
              className="w-full px-3 py-2 text-[13px] rounded-[var(--radius-sm)] resize-none placeholder:text-[var(--text-tertiary)]"
              style={{ backgroundColor: 'var(--surface-raised)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
            />
            <button
              onClick={handleSave}
              disabled={saving || !formName.trim()}
              className="btn-gradient w-full py-2 text-[13px] rounded-[var(--radius-sm)] disabled:opacity-40"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {saving ? '保存中...' : '保存预设'}
            </button>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="flex items-center justify-center py-8">
            <div className="w-5 h-5 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: 'var(--theme-from)', borderTopColor: 'transparent' }} />
          </div>
        )}

        {/* Empty state */}
        {!loading && presets.length === 0 && (
          <div className="text-center py-12 animate-fade-in-up">
            <div className="w-12 h-12 mx-auto mb-3 rounded-full flex items-center justify-center animate-float" style={{ background: 'var(--theme-gradient)', opacity: 0.15 }}>
              <svg className="w-6 h-6" style={{ color: 'var(--text-tertiary)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </div>
            <p className="text-[13px] font-medium" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>还没有预设</p>
            <p className="text-[11px] mt-1" style={{ color: 'var(--text-tertiary)', opacity: 0.7 }}>点击“新建预设”保存常用参数</p>
          </div>
        )}
        {/* Preset list */}
        {presets.map((p, idx) => (
          <div
            key={p.id}
            className="p-3 rounded-[var(--radius-md)] space-y-2 stagger-child"
            style={{ backgroundColor: 'var(--surface-raised)', border: '1px solid var(--border)', animationDelay: `${idx * 40}ms` }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}>{p.name}</span>
                <span
                  className="px-2 py-0.5 text-[10px] font-medium rounded-[var(--radius-sm)]"
                  style={{ backgroundColor: 'var(--accent-subtle)', color: 'var(--accent-text)' }}
                >
                  {getModeLabel(p.mode).zh}
                </span>
              </div>
              <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                {new Date(p.created_at).toLocaleDateString()}
              </span>
            </div>

            {p.controls_json.prompt_brief && (
              <p className="text-[12px] line-clamp-2" style={{ color: 'var(--text-secondary)' }}>{p.controls_json.prompt_brief}</p>
            )}

            <div className="flex gap-2">
              <button
                onClick={() => handleApply(p)}
                className="flex-1 py-1.5 text-[11px] font-semibold rounded-[var(--radius-sm)]"
                style={{ color: 'var(--accent-text)', border: '1px solid var(--border)', fontFamily: 'var(--font-display)' }}
              >
                应用
              </button>
              <button
                onClick={() => handleDelete(p.id)}
                className="px-3 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
                style={{ color: 'var(--rose)', border: '1px solid var(--border)' }}
              >
                删除
              </button>
            </div>
          </div>
        ))}

        {/* Load more */}
        {hasMore && (
          <button
            onClick={() => loadPresets(presets.length)}
            className="w-full py-2 text-[12px] font-medium"
            style={{ color: 'var(--accent-text)' }}
          >
            加载更多
          </button>
        )}
      </div>
    </div>
  );
}
