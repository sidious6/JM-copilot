import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { MODE_LABELS, GENERATION_MODES } from '@aigc/shared';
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

  // 新建预设表单
  const [showForm, setShowForm] = useState(false);
  const [formName, setFormName] = useState('');
  const [formMode, setFormMode] = useState<GenerationMode>('text2img');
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
    // 将预设参数写入 chrome.storage.local，生成页加载时读取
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
      {/* 顶栏 */}
      <div className="flex items-center justify-between p-3">
        <h2 className="text-base font-medium text-[#0f172a]">预设</h2>
        <button
          onClick={() => setShowForm(!showForm)}
          className="px-3 py-1 text-xs font-medium text-[#0061FF] border border-[#0061FF]/20 rounded-lg hover:bg-blue-50"
        >
          {showForm ? '取消' : '新建预设'}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* 新建预设表单 */}
        {showForm && (
          <div className="p-3 bg-[#f0f4ff] rounded-lg space-y-2 border border-[#0061FF]/10">
            <input
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              placeholder="预设名称"
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF]"
            />
            <div className="flex gap-1">
              {GENERATION_MODES.map((m) => (
                <button
                  key={m}
                  onClick={() => setFormMode(m)}
                  className={`flex-1 py-1.5 text-xs rounded-md transition-colors ${
                    formMode === m
                      ? 'bg-gradient-to-r from-[#0061FF]/80 to-[#60EFFF]/80 text-white'
                      : 'bg-white text-[#64748b] hover:bg-gray-100 border border-gray-200'
                  }`}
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
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF]"
            />
            <textarea
              value={formAsset}
              onChange={(e) => setFormAsset(e.target.value)}
              placeholder="素材描述（选填）"
              rows={2}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF]"
            />
            <button
              onClick={handleSave}
              disabled={saving || !formName.trim()}
              className="w-full py-2 text-sm font-medium text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded-lg hover:shadow-md disabled:opacity-50"
            >
              {saving ? '保存中...' : '保存预设'}
            </button>
          </div>
        )}

        {/* 加载中 */}
        {loading && (
          <p className="text-sm text-[#94a3b8] text-center py-8">加载中...</p>
        )}

        {/* 空状态 */}
        {!loading && presets.length === 0 && (
          <div className="text-center py-8">
            <p className="text-sm text-[#94a3b8]">暂无预设</p>
            <p className="text-xs text-[#94a3b8]/70 mt-1">点击"新建预设"保存常用参数</p>
          </div>
        )}

        {/* 预设列表 */}
        {presets.map((p) => (
          <div
            key={p.id}
            className="p-3 bg-white border border-gray-100 rounded-lg space-y-2 shadow-[0_1px_4px_rgba(0,97,255,0.06)]"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-[#0f172a]">{p.name}</span>
                <span className="px-1.5 py-0.5 text-xs bg-gradient-to-r from-[#0061FF]/10 to-[#60EFFF]/10 text-[#0061FF] rounded">
                  {MODE_LABELS[p.mode as GenerationMode]?.zh ?? p.mode}
                </span>
              </div>
              <span className="text-xs text-[#94a3b8]">
                {new Date(p.created_at).toLocaleDateString()}
              </span>
            </div>

            {p.controls_json.prompt_brief && (
              <p className="text-xs text-[#64748b] line-clamp-2">{p.controls_json.prompt_brief}</p>
            )}

            <div className="flex gap-2">
              <button
                onClick={() => handleApply(p)}
                className="flex-1 py-1.5 text-xs font-medium text-[#0061FF] border border-[#0061FF]/20 rounded-lg hover:bg-blue-50"
              >
                应用
              </button>
              <button
                onClick={() => handleDelete(p.id)}
                className="px-3 py-1.5 text-xs text-[#f5576c] border border-[#f5576c]/20 rounded-lg hover:bg-red-50"
              >
                删除
              </button>
            </div>
          </div>
        ))}

        {/* 加载更多 */}
        {hasMore && (
          <button
            onClick={() => loadPresets(presets.length)}
            className="w-full py-2 text-xs text-gray-500 hover:text-gray-700"
          >
            加载更多
          </button>
        )}
      </div>
    </div>
  );
}
