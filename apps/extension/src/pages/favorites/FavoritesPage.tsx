import { useState, useEffect, useCallback } from 'react';
import { MSG_ACTIONS } from '@aigc/shared';
import type { BilingualResult, VariantItem } from '@aigc/shared';
import { fetchFavorites, removeFavorite } from '@/lib/api';
import type { FavoriteItem } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatStoryboardShotsBlock } from '@/lib/storyboard-text';

export function FavoritesPage() {
  const { toast } = useToast();
  const { lang, setLang } = useLanguage();
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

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

  const handleCopy = useCallback((result: BilingualResult) => {
    const r = result[lang];
    const isZh = lang === 'zh';
    const parts = [r.prompt];
    if (r.shots && r.shots.length > 0) {
      parts.push(`\n${isZh ? '--- 分镜 ---' : '--- Storyboard ---'}\n${formatStoryboardShotsBlock(r.shots, isZh)}`);
    }
    if (r.negative) parts.push(`\n${isZh ? '不希望出现：' : 'Negative:'} ${r.negative}`);
    if (r.params) parts.push(`\n${isZh ? '参数建议：' : 'Params:'} ${r.params}`);
    const text = parts.filter(Boolean).join('\n');
    navigator.clipboard.writeText(text).then(() => toast('已复制', 'success'));
  }, [lang, toast]);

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
        payload: { mode: 'image', prompt: r.prompt, negative: r.negative, params: '' },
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
      fullPrompt += `\n\n${formatStoryboardShotsBlock(r.shots, isZh)}`;
    }
    chrome.runtime.sendMessage(
      {
        action: MSG_ACTIONS.FILL_PROMPT,
        payload: { mode: 'image', prompt: fullPrompt, negative: r.negative, params: r.params },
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
  }, [lang, toast, handleCopy]);

  return (
    <div className="flex flex-col h-full">
      {/* Language toggle */}
      <div className="flex items-center gap-2 p-3">
        <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>显示语言：</span>
                  <button
                    onClick={() => setLang('zh')}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-[var(--radius-sm)]"
                    style={{ background: lang === 'zh' ? 'var(--theme-gradient)' : 'var(--surface-overlay)', color: lang === 'zh' ? '#fff' : 'var(--text-secondary)' }}
                  >
                    中文
                  </button>
                  <button
                    onClick={() => setLang('en')}
                    className="px-2.5 py-1 text-[11px] font-medium rounded-[var(--radius-sm)]"
                    style={{ background: lang === 'en' ? 'var(--theme-gradient)' : 'var(--surface-overlay)', color: lang === 'en' ? '#fff' : 'var(--text-secondary)' }}
                  >
          English
        </button>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto">
        {favorites.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center h-full px-6 animate-fade-in-up" style={{ color: 'var(--text-tertiary)' }}>
            <div className="w-12 h-12 mb-3 rounded-full flex items-center justify-center animate-float" style={{ background: 'var(--theme-gradient)', opacity: 0.15 }}>
              <svg className="w-6 h-6" style={{ color: 'var(--text-tertiary)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z" />
              </svg>
            </div>
            <p className="text-[13px] font-medium" style={{ fontFamily: 'var(--font-display)' }}>收藏夹还是空的</p>
            <p className="text-[11px] mt-1">生成后点击收藏，留住你喜欢的灵感</p>
          </div>
        )}

        {favorites.map((fav, idx) => {
          const result = fav.message?.content_json;
          if (!result) return null;

          const r = result[lang];
          const time = new Date(fav.created_at);
          const timeStr = `${time.getMonth() + 1}/${time.getDate()} ${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`;

          return (
            <div
              key={fav.id}
              className="mx-3 mb-2 p-3 rounded-[var(--radius-md)] stagger-child"
              style={{ backgroundColor: 'var(--surface-raised)', border: '1px solid var(--border)', animationDelay: `${idx * 40}ms` }}
            >
              {/* Prompt */}
              <section className="p-3 rounded-[var(--radius-sm)] mb-2" style={{ backgroundColor: 'var(--accent-subtle)' }}>
                <p className="text-[10px] font-semibold mb-1 tracking-wide uppercase" style={{ color: 'var(--accent-text)', fontFamily: 'var(--font-display)' }}>
                  {r.shots && r.shots.length > 0
                    ? (lang === 'zh' ? '总述' : 'Overview')
                    : 'Prompt'}
                </p>
                <p className="text-[12px] whitespace-pre-wrap line-clamp-4 leading-relaxed" style={{ color: 'var(--text-primary)' }}>{r.prompt}</p>
              </section>

              {/* Storyboard shots */}
              {r.shots && r.shots.length > 0 && (
                <div className="space-y-1.5 mb-2">
                  <p className="text-[10px] font-semibold px-0.5 tracking-wide" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>
                    {lang === 'zh' ? `分镜 (${r.shots.length})` : `Storyboard (${r.shots.length})`}
                  </p>
                  {r.shots.map((shot) => (
                    <section
                      key={shot.shot}
                      className="p-2.5 rounded-[var(--radius-sm)]"
                      style={{ backgroundColor: 'var(--violet-subtle)', border: '1px solid var(--border)' }}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className="inline-flex items-center justify-center w-5 h-5 rounded-full text-[9px] font-bold"
                          style={{ backgroundColor: 'var(--violet)', color: 'var(--text-inverse)' }}
                        >
                          {shot.shot}
                        </span>
                        <div className="flex items-center gap-2 text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                          <span>{shot.scale}</span>
                          <span style={{ color: 'var(--border-strong)' }}>/</span>
                          <span>{shot.camera}</span>
                          <span style={{ color: 'var(--border-strong)' }}>/</span>
                          <span>{shot.duration}</span>
                        </div>
                      </div>
                      <p className="text-[12px] whitespace-pre-wrap line-clamp-3 leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                        {shot.description}
                      </p>
                      {shot.voiceover && (
                        <p className="text-[10px] mt-1 flex items-start gap-1" style={{ color: 'var(--violet-text)' }}>
                          <span className="shrink-0 font-medium">{lang === 'zh' ? '旁白:' : 'VO:'}</span>
                          <span>{shot.voiceover}</span>
                        </p>
                      )}
                      {shot.sound && (
                        <p className="text-[10px] mt-1 flex items-start gap-1" style={{ color: 'var(--amber)' }}>
                          <span className="shrink-0 font-medium">{lang === 'zh' ? '音效:' : 'Sound:'}</span>
                          <span>{shot.sound}</span>
                        </p>
                      )}
                    </section>
                  ))}
                </div>
              )}

              {/* Negative */}
              {r.negative && (
                <section className="p-3 rounded-[var(--radius-sm)] mb-2" style={{ backgroundColor: 'var(--rose-subtle)' }}>
                  <p className="text-[10px] font-semibold mb-0.5 tracking-wide uppercase" style={{ color: 'var(--rose)', fontFamily: 'var(--font-display)' }}>{lang === 'zh' ? '不希望出现' : 'Negative'}</p>
                  <p className="text-[12px] whitespace-pre-wrap line-clamp-2" style={{ color: 'var(--text-primary)' }}>{r.negative}</p>
                </section>
              )}

              {/* Params */}
              {r.params && (
                <section className="p-3 rounded-[var(--radius-sm)] mb-2" style={{ backgroundColor: 'var(--sage-subtle)' }}>
                  <p className="text-[10px] font-semibold mb-0.5 tracking-wide uppercase" style={{ color: 'var(--sage)', fontFamily: 'var(--font-display)' }}>{lang === 'zh' ? '参数建议' : 'Params'}</p>
                  <p className="text-[12px] whitespace-pre-wrap line-clamp-2" style={{ color: 'var(--text-primary)' }}>{r.params}</p>
                </section>
              )}

              {/* Variant list */}
              {r.variants && r.variants.length > 0 && (
                <div className="space-y-1.5 mb-2">
                  <p className="text-[10px] font-semibold px-0.5 tracking-wide" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>
                    变体 ({r.variants.length})
                  </p>
                  {r.variants.map((v, i) => {
                    const vr = v[lang];
                    return (
                      <section
                        key={i}
                        className="p-2.5 rounded-[var(--radius-sm)]"
                        style={{ backgroundColor: 'var(--violet-subtle)', border: '1px solid var(--border)' }}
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
                          {vr.prompt}
                        </p>
                        {vr.negative && (
                          <p className="text-[10px] mb-1.5" style={{ color: 'var(--rose)' }}>
                            <span className="font-medium">不希望出现：</span>{vr.negative}
                          </p>
                        )}
                        <div className="flex gap-1.5">
                          <button
                            onClick={() => handleFillVariant(v)}
                            className="btn-gradient px-3 py-1 text-[10px] rounded-[var(--radius-sm)]"
                          >
                            填入即梦
                          </button>
                          <button
                            onClick={() => handleCopyVariant(v)}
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
              )}

              {/* Action bar */}
              <div className="flex items-center justify-between mt-2 pt-2" style={{ borderTop: '1px solid var(--border)' }}>
                <span className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>{timeStr}</span>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => handleFill(result)}
                    className="btn-gradient px-3 py-1.5 text-[10px] rounded-[var(--radius-sm)]"
                  >
                    填入即梦
                  </button>
                  <button
                    onClick={() => handleCopy(result)}
                    className="px-3 py-1.5 text-[10px] font-medium rounded-[var(--radius-sm)]"
                    style={{ color: 'var(--accent-text)', border: '1px solid var(--border)' }}
                  >
                    复制
                  </button>
                  <button
                    onClick={() => handleRemove(fav.id)}
                    disabled={removing === fav.id}
                    className="px-3 py-1.5 text-[10px] font-medium rounded-[var(--radius-sm)] disabled:opacity-40"
                    style={{ color: 'var(--rose)', border: '1px solid var(--border)' }}
                  >
                    {removing === fav.id ? '...' : '取消收藏'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* Load more */}
        {hasMore && (
          <button
            onClick={() => load(false)}
            disabled={loading}
            className="w-full py-3 text-[12px] font-medium disabled:opacity-40"
            style={{ color: 'var(--accent-text)' }}
          >
            {loading ? '加载中...' : '加载更多'}
          </button>
        )}

        {loading && favorites.length === 0 && (
          <div className="flex items-center justify-center py-8">
            <div className="w-5 h-5 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: 'var(--theme-from)', borderTopColor: 'transparent' }} />
          </div>
        )}
      </div>
    </div>
  );
}
