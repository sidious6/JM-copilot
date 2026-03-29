import { useState, useEffect, useCallback } from 'react';
import { MSG_ACTIONS } from '@aigc/shared';
import type { BilingualResult, VariantItem } from '@aigc/shared';
import { fetchFavorites, removeFavorite } from '@/lib/api';
import type { FavoriteItem } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

type Lang = 'zh' | 'en';

export function FavoritesPage() {
  const { toast } = useToast();
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>('zh');

  const load = useCallback(async (reset = false) => {
    setLoading(true);
    try {
      const offset = reset ? 0 : favorites.length;
      const res = await fetchFavorites(30, offset);
      setFavorites(reset ? res.favorites : [...favorites, ...res.favorites]);
      setHasMore(res.has_more);
    } catch {
      toast('加载收藏失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [favorites, toast]);

  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRemove = useCallback(async (id: string) => {
    setRemoving(id);
    try {
      await removeFavorite(id);
      setFavorites((prev) => prev.filter((f) => f.id !== id));
      toast('已取消收藏', 'success');
    } catch {
      toast('取消收藏失败', 'error');
    } finally {
      setRemoving(null);
    }
  }, [toast]);

  const formatShotsText = useCallback((shots: BilingualResult['zh']['shots'], isZh: boolean) => {
    if (!shots || shots.length === 0) return '';
    return shots.map((s) => {
      const lines = isZh
        ? [`[镜头${s.shot}] ${s.description}`, `景别: ${s.scale} | 运镜: ${s.camera} | 时长: ${s.duration}`]
        : [`[Shot ${s.shot}] ${s.description}`, `Scale: ${s.scale} | Camera: ${s.camera} | Duration: ${s.duration}`];
      if (s.voiceover) {
        lines.push(`${isZh ? '旁白' : 'Voiceover'}: ${s.voiceover}`);
      }
      if (s.sound) {
        lines.push(`${isZh ? '音乐/音效' : 'Sound'}: ${s.sound}`);
      }
      return lines.join('\n');
    }).join('\n\n');
  }, []);

  const handleCopy = useCallback((result: BilingualResult) => {
    const r = result[lang];
    const isZh = lang === 'zh';
    const parts = [r.prompt];
    if (r.shots && r.shots.length > 0) {
      parts.push(`\n${isZh ? '--- 分镜 ---' : '--- Storyboard ---'}\n${formatShotsText(r.shots, isZh)}`);
    }
    if (r.negative) parts.push(`\n${isZh ? '不希望出现：' : 'Negative:'} ${r.negative}`);
    if (r.params) parts.push(`\n${isZh ? '参数建议：' : 'Params:'} ${r.params}`);
    const text = parts.filter(Boolean).join('\n');
    navigator.clipboard.writeText(text).then(() => toast('已复制', 'success'));
  }, [lang, toast, formatShotsText]);

  const handleCopyVariant = useCallback((v: VariantItem) => {
    const r = v[lang];
    const parts = [r.prompt];
    if (r.negative) parts.push(`\n不希望出现：${r.negative}`);
    navigator.clipboard.writeText(parts.join('\n')).then(() => toast('已复制', 'success'));
  }, [lang, toast]);

  const handleFillVariant = useCallback((v: VariantItem) => {
    const r = v[lang];
    chrome.runtime.sendMessage(
      {
        action: MSG_ACTIONS.FILL_PROMPT,
        payload: { mode: 'text2img', prompt: r.prompt, negative: r.negative, params: '' },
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
  }, [lang, toast]);

  const handleFill = useCallback((result: BilingualResult) => {
    const r = result[lang];
    const isZh = lang === 'zh';
    let fullPrompt = r.prompt;
    if (r.shots && r.shots.length > 0) {
      fullPrompt += `\n\n${formatShotsText(r.shots, isZh)}`;
    }
    chrome.runtime.sendMessage(
      {
        action: MSG_ACTIONS.FILL_PROMPT,
        payload: { mode: 'text2img', prompt: fullPrompt, negative: r.negative, params: r.params },
      },
      (response) => {
        if (response?.success) {
          toast('已填入即梦', 'success');
        } else {
          handleCopy(result);
          toast('填入失败，已复制到剪贴板，请手动粘贴到即梦输入框', 'info');
        }
      },
    );
  }, [lang, toast, handleCopy, formatShotsText]);

  return (
    <div className="flex flex-col h-full">
      {/* 语言切换 */}
      <div className="flex items-center gap-2 p-3">
        <span className="text-xs text-gray-500">显示语言：</span>
        <button
          onClick={() => setLang('zh')}
          className={`px-2 py-0.5 text-xs rounded ${lang === 'zh' ? 'bg-gradient-to-r from-[#0061FF]/80 to-[#60EFFF]/80 text-white' : 'bg-gray-100 text-[#64748b]'}`}
        >
          中文
        </button>
        <button
          onClick={() => setLang('en')}
          className={`px-2 py-0.5 text-xs rounded ${lang === 'en' ? 'bg-gradient-to-r from-[#0061FF]/80 to-[#60EFFF]/80 text-white' : 'bg-gray-100 text-[#64748b]'}`}
        >
          English
        </button>
      </div>

      {/* 列表 */}
      <div className="flex-1 overflow-y-auto">
        {favorites.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center h-full text-gray-400">
            <p className="text-sm">暂无收藏</p>
          </div>
        )}

        {favorites.map((fav) => {
          const result = fav.message?.content_json;
          if (!result) return null;

          const r = result[lang];
          const time = new Date(fav.created_at);
          const timeStr = `${time.getMonth() + 1}/${time.getDate()} ${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;

          return (
            <div key={fav.id} className="mx-3 mb-2 p-3 rounded-xl bg-white shadow-[0_1px_4px_rgba(0,97,255,0.06)]">
              {/* Prompt */}
              <section className="p-2 bg-gradient-to-br from-blue-50 to-cyan-50 rounded-lg mb-2">
                <p className="text-[10px] text-[#0061FF] mb-0.5">
                  {r.shots && r.shots.length > 0
                    ? (lang === 'zh' ? '总述' : 'Overview')
                    : 'Prompt'}
                </p>
                <p className="text-xs text-gray-800 whitespace-pre-wrap line-clamp-4">{r.prompt}</p>
              </section>

              {/* 分镜卡片 */}
              {r.shots && r.shots.length > 0 && (
                <div className="space-y-1.5 mb-2">
                  <p className="text-[10px] text-[#64748b] font-medium px-0.5">
                    {lang === 'zh' ? `分镜 (${r.shots.length})` : `Storyboard (${r.shots.length})`}
                  </p>
                  {r.shots.map((shot) => (
                    <section
                      key={shot.shot}
                      className="p-2 bg-gradient-to-br from-violet-50 to-indigo-50 rounded-lg border border-violet-100/60"
                    >
                      <div className="flex items-center gap-1.5 mb-1">
                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-[#0061FF]/10 text-[#0061FF] text-[8px] font-bold">
                          {shot.shot}
                        </span>
                        <div className="flex items-center gap-1.5 text-[9px] text-[#64748b]">
                          <span>{shot.scale}</span>
                          <span className="text-violet-300">|</span>
                          <span>{shot.camera}</span>
                          <span className="text-violet-300">|</span>
                          <span>{shot.duration}</span>
                        </div>
                      </div>
                      <p className="text-xs text-gray-800 whitespace-pre-wrap line-clamp-3">
                        {shot.description}
                      </p>
                      {shot.voiceover && (
                        <p className="text-[10px] text-blue-700 mt-1 flex items-start gap-1">
                          <span className="shrink-0">{lang === 'zh' ? '旁白:' : 'VO:'}</span>
                          <span>{shot.voiceover}</span>
                        </p>
                      )}
                      {shot.sound && (
                        <p className="text-[10px] text-amber-700 mt-1 flex items-start gap-1">
                          <span className="shrink-0">{lang === 'zh' ? '音效:' : 'Sound:'}</span>
                          <span>{shot.sound}</span>
                        </p>
                      )}
                    </section>
                  ))}
                </div>
              )}

              {/* 负向 */}
              {r.negative && (
                <section className="p-2 bg-gradient-to-br from-pink-50 to-rose-50 rounded-lg mb-2">
                  <p className="text-[10px] text-[#f5576c] mb-0.5">{lang === 'zh' ? '不希望出现' : 'Negative'}</p>
                  <p className="text-xs text-gray-800 whitespace-pre-wrap line-clamp-2">{r.negative}</p>
                </section>
              )}

              {/* 参数 */}
              {r.params && (
                <section className="p-2 bg-gradient-to-br from-emerald-50 to-teal-50 rounded-lg mb-2">
                  <p className="text-[10px] text-emerald-500 mb-0.5">{lang === 'zh' ? '参数建议' : 'Params'}</p>
                  <p className="text-xs text-gray-800 whitespace-pre-wrap line-clamp-2">{r.params}</p>
                </section>
              )}

              {/* 变体列表 */}
              {r.variants && r.variants.length > 0 && (
                <div className="space-y-1.5 mb-2">
                  <p className="text-[10px] text-[#64748b] font-medium px-0.5">
                    变体 ({r.variants.length})
                  </p>
                  {r.variants.map((v, i) => {
                    const vr = v[lang];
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
                          {vr.prompt}
                        </p>
                        {vr.negative && (
                          <p className="text-[10px] text-pink-600 mb-1.5">
                            <span className="font-medium">不希望出现：</span>{vr.negative}
                          </p>
                        )}
                        <div className="flex gap-1">
                          <button
                            onClick={() => handleFillVariant(v)}
                            className="px-2 py-0.5 text-[10px] text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded hover:shadow-sm transition-all"
                          >
                            填入即梦
                          </button>
                          <button
                            onClick={() => handleCopyVariant(v)}
                            className="px-2 py-0.5 text-[10px] text-[#0061FF] border border-[#0061FF]/20 rounded hover:bg-blue-50"
                          >
                            复制
                          </button>
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}

              {/* 操作栏 */}
              <div className="flex items-center justify-between mt-2">
                <span className="text-[10px] text-[#94a3b8]">{timeStr}</span>
                <div className="flex gap-1">
                  <button
                    onClick={() => handleFill(result)}
                    className="px-2 py-1 text-[10px] text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded hover:shadow-sm transition-all"
                  >
                    填入即梦
                  </button>
                  <button
                    onClick={() => handleCopy(result)}
                    className="px-2 py-1 text-[10px] text-[#0061FF] border border-[#0061FF]/20 rounded hover:bg-blue-50"
                  >
                    复制
                  </button>
                  <button
                    onClick={() => handleRemove(fav.id)}
                    disabled={removing === fav.id}
                    className="px-2 py-1 text-[10px] text-[#f5576c] border border-[#f5576c]/20 rounded hover:bg-red-50 disabled:opacity-40"
                  >
                    {removing === fav.id ? '...' : '取消收藏'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* 加载更多 */}
        {hasMore && (
          <button
            onClick={() => load(false)}
            disabled={loading}
            className="w-full py-3 text-xs text-[#0061FF] hover:bg-blue-50 disabled:opacity-40"
          >
            {loading ? '加载中...' : '加载更多'}
          </button>
        )}

        {loading && favorites.length === 0 && (
          <div className="flex items-center justify-center py-8">
            <div className="w-5 h-5 border-2 border-[#0061FF] border-t-transparent rounded-full animate-spin" />
          </div>
        )}
      </div>
    </div>
  );
}
