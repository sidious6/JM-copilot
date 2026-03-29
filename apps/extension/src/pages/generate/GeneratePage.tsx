import { useState, useCallback, useEffect, useRef } from 'react';
import { GENERATION_MODES, MODE_LABELS, MSG_ACTIONS, TEXT2IMG_SUB_MODE_LABELS } from '@aigc/shared';
import type { BilingualResult, PageContext, ShotItem, SuggestionItem, Text2ImgSubMode, VariantItem } from '@aigc/shared';
import { addFavorite, uploadAsset, deleteAsset, startVariantGeneration } from '@/lib/api';
import type { AssetItem } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';
import { useGeneration } from '@/contexts/GenerationContext';
import { VariantInput } from './VariantInput';
import { VariantGrid } from './VariantGrid';

type Lang = 'zh' | 'en';

export function GeneratePage() {
  const { toast } = useToast();
  const gen = useGeneration();

  // local-only input state (not shared globally)
  const [promptBrief, setPromptBrief] = useState('');
  const [assetText, setAssetText] = useState('');
  const [lang, setLang] = useState<Lang>('zh');
  const [chatInput, setChatInput] = useState('');

  // per-message favorite tracking
  const [favoritedMap, setFavoritedMap] = useState<Record<string, boolean>>({});
  const [favoritingId, setFavoritingId] = useState<string | null>(null);

  // asset state
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  // page context
  const [pageContext, setPageContext] = useState<PageContext | null>(null);

  // variant sub-mode
  const [subMode, setSubMode] = useState<Text2ImgSubMode>('standard');
  const [variantLoading, setVariantLoading] = useState(false);
  const [variantStreamText, setVariantStreamText] = useState('');
  const [variantResult, setVariantResult] = useState<{ baseStyle: string; params?: string; variants: VariantItem[] } | null>(null);

  // auto-scroll
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollToBottom = useCallback(() => {
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, []);

  // aliases from context
  const { loading, streamText, messages, conversationId, mode, disconnected } = gen;
  const inConversation = conversationId !== null || messages.length > 0;

  // read Jimeng page context
  const fetchPageContext = useCallback(() => {
    chrome.runtime.sendMessage(
      { action: MSG_ACTIONS.READ_PAGE_CONTEXT },
      (response) => {
        if (response?.success && response.context) {
          setPageContext(response.context);
        }
      },
    );
  }, []);

  // apply preset on mount
  useEffect(() => {
    fetchPageContext();
    chrome.storage.local.get('apply_preset', (preset) => {
      const p = preset.apply_preset;
      if (p) {
        gen.setMode(p.mode || 'text2img');
        if (p.prompt_brief) setPromptBrief(p.prompt_brief);
        if (p.asset_text) setAssetText(p.asset_text);
        chrome.storage.local.remove('apply_preset');
      }
    });
  }, []);

  // auto-scroll
  useEffect(() => {
    if (messages.length > 0 || streamText) scrollToBottom();
  }, [messages, streamText, scrollToBottom]);

  const handleNewConversation = useCallback(() => {
    gen.reset();
    setFavoritedMap({});
    setChatInput('');
  }, [gen]);

  const handleGenerate = useCallback(() => {
    if (!promptBrief.trim()) {
      toast('请输入需求描述', 'error');
      return;
    }
    chrome.runtime.sendMessage(
      { action: MSG_ACTIONS.READ_PAGE_CONTEXT },
      (response) => {
        const ctx = response?.success ? response.context : pageContext;
        if (ctx) setPageContext(ctx);
        gen.generate(promptBrief.trim(), assetText.trim() || undefined, assets.map(a => a.id), ctx || undefined);
      },
    );
  }, [promptBrief, assetText, assets, pageContext, gen, toast]);

  const handleChat = useCallback((text: string, intent?: string) => {
    gen.chat(text, intent);
    setChatInput('');
  }, [gen]);

  const handleRecover = useCallback(async () => {
    await gen.recover();
    toast('已恢复最新结果', 'success');
  }, [gen, toast]);
  const formatShotsText = useCallback((shots: ShotItem[] | undefined, isZh: boolean) => {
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

  const buildCopyText = useCallback((r: BilingualResult[keyof BilingualResult]) => {
    const isZh = lang === 'zh';
    const parts = [r.prompt];
    if (r.shots && r.shots.length > 0) {
      parts.push(`\n${isZh ? '--- 分镜 ---' : '--- Storyboard ---'}\n${formatShotsText(r.shots, isZh)}`);
    }
    if (r.negative) parts.push(`\n${isZh ? '不希望出现：' : 'Negative:'} ${r.negative}`);
    if (r.params) parts.push(`\n${isZh ? '参数建议：' : 'Params:'} ${r.params}`);
    return parts.filter(Boolean).join('\n');
  }, [lang, formatShotsText]);

  const handleCopyMessage = useCallback((result: BilingualResult) => {
    navigator.clipboard.writeText(buildCopyText(result[lang])).then(() => toast('已复制', 'success'));
  }, [lang, toast, buildCopyText]);

  const handleFillMessage = useCallback((result: BilingualResult) => {
    const r = result[lang];
    const isZh = lang === 'zh';
    let fullPrompt = r.prompt;
    if (r.shots && r.shots.length > 0) {
      fullPrompt += `\n\n${formatShotsText(r.shots, isZh)}`;
    }
    chrome.runtime.sendMessage(
      {
        action: MSG_ACTIONS.FILL_PROMPT,
        payload: { mode, prompt: fullPrompt, negative: r.negative, params: r.params },
      },
      (response) => {
        if (response?.success) {
          toast('已填入即梦', 'success');
        } else {
          navigator.clipboard.writeText(buildCopyText(r)).then(() => {
            toast('填入失败，已复制到剪贴板，请手动粘贴到即梦输入框', 'info');
          });
        }
      },
    );
  }, [lang, mode, toast, formatShotsText, buildCopyText]);

  const handleFavoriteMessage = useCallback(async (messageId: string) => {
    if (favoritedMap[messageId] || favoritingId) return;
    setFavoritingId(messageId);
    try {
      await addFavorite(messageId);
      setFavoritedMap((prev) => ({ ...prev, [messageId]: true }));
      toast('已收藏', 'success');
    } catch {
      toast('收藏失败', 'error');
    } finally {
      setFavoritingId(null);
    }
  }, [favoritedMap, favoritingId, toast]);

  // asset upload
  const handleUploadFiles = useCallback(async (files: FileList | File[]) => {
    const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArr.length === 0) return;
    setUploading(true);
    try {
      const results = await Promise.all(fileArr.map((f) => uploadAsset(f)));
      setAssets((prev) => [...prev, ...results]);
      toast(`已上传 ${results.length} 张参考图`, 'success');
    } catch {
      toast('上传失败', 'error');
    } finally {
      setUploading(false);
    }
  }, [toast]);

  const handleRemoveAsset = useCallback(async (id: string) => {
    try {
      await deleteAsset(id);
      setAssets((prev) => prev.filter((a) => a.id !== id));
    } catch {
      toast('删除失败', 'error');
    }
  }, [toast]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length > 0) {
      handleUploadFiles(e.dataTransfer.files);
    }
  }, [handleUploadFiles]);

  const isImgMode = mode === 'img2img' || mode === 'img2video';
  const isVariantMode = mode === 'text2img' && subMode === 'variant';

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
  }, [pageContext, toast]);

  // -- Render: result card for a single assistant message --
  const renderResultCard = (result: BilingualResult, messageId: string) => {
    const r = result[lang];
    const isFav = favoritedMap[messageId];
    const isFaving = favoritingId === messageId;

    return (
      <div className="space-y-2">
        {/* Prompt / Overview */}
        <section className="p-2 bg-gradient-to-br from-blue-50 to-cyan-50 rounded-lg">
          <p className="text-[10px] text-[#0061FF] mb-0.5">
            {r.shots && r.shots.length > 0
              ? (lang === 'zh' ? '总述' : 'Overview')
              : 'Prompt'}
          </p>
          <p className="text-xs text-gray-800 whitespace-pre-wrap">{r.prompt}</p>
        </section>

        {/* Storyboard shots */}
        {r.shots && r.shots.length > 0 && (
          <div className="space-y-1.5">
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
                <p className="text-xs text-gray-800 whitespace-pre-wrap leading-relaxed">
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

        {/* Negative */}
        {r.negative && (
          <section className="p-2 bg-gradient-to-br from-pink-50 to-rose-50 rounded-lg">
            <p className="text-[10px] text-[#f5576c] mb-0.5">{lang === 'zh' ? '不希望出现' : 'Negative'}</p>
            <p className="text-xs text-gray-800 whitespace-pre-wrap">{r.negative}</p>
          </section>
        )}

        {/* Params */}
        {r.params && (
          <section className="p-2 bg-gradient-to-br from-emerald-50 to-teal-50 rounded-lg">
            <p className="text-[10px] text-emerald-500 mb-0.5">{lang === 'zh' ? '参数建议' : 'Params'}</p>
            <p className="text-xs text-gray-800 whitespace-pre-wrap">{r.params}</p>
          </section>
        )}

        {/* Action buttons */}
        <div className="flex gap-1">
          <button
            onClick={() => handleFillMessage(result)}
            className="px-2 py-1 text-[10px] text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded hover:shadow-sm transition-all"
          >
            填入即梦
          </button>
          <button
            onClick={() => handleCopyMessage(result)}
            className="px-2 py-1 text-[10px] text-[#0061FF] border border-[#0061FF]/20 rounded hover:bg-blue-50"
          >
            复制
          </button>
          <button
            onClick={() => handleFavoriteMessage(messageId)}
            disabled={isFav || isFaving}
            className={`px-2 py-1 text-[10px] rounded border transition-all ${
              isFav
                ? 'bg-amber-50 text-amber-600 border-amber-200'
                : 'text-[#64748b] border-gray-200 hover:bg-[#f0f4ff]'
            } disabled:opacity-50`}
          >
            {isFav ? '已收藏' : isFaving ? '...' : '收藏'}
          </button>
        </div>
      </div>
    );
  };

  // -- INITIAL STATE: full input area --
  if (!inConversation) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-white/90">
          {/* Mode selector: hide when variant result is showing */}
          {!variantResult && (
          <div className="flex gap-1">
            {GENERATION_MODES.map((m) => (
              <button
                key={m}
                onClick={() => { gen.setMode(m); if (m !== 'text2img') setSubMode('standard'); }}
                disabled={loading || variantLoading}
                className={`flex-1 py-1.5 text-xs rounded-xl transition-all duration-200 ${
                  mode === m
                    ? 'bg-gradient-to-r from-[#0061FF]/80 to-[#60EFFF]/80 text-white font-medium shadow-sm'
                    : 'bg-[#f0f4ff] text-[#64748b] hover:bg-blue-50'
                }`}
              >
                {MODE_LABELS[m].zh}
              </button>
            ))}
          </div>
          )}

          {/* text2img sub-mode selector: hide when variant result is showing */}
          {mode === 'text2img' && !variantResult && (
            <div className="flex gap-1">
              {(Object.keys(TEXT2IMG_SUB_MODE_LABELS) as Text2ImgSubMode[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setSubMode(s)}
                  disabled={loading || variantLoading}
                  className={`px-3 py-1 text-[11px] rounded-lg transition-all ${
                    subMode === s
                      ? 'bg-[#0061FF]/10 text-[#0061FF] font-medium'
                      : 'text-[#94a3b8] hover:bg-gray-50'
                  }`}
                >
                  {TEXT2IMG_SUB_MODE_LABELS[s]}
                </button>
              ))}
            </div>
          )}

          {/* Variant mode input: hide after result is ready */}
          {isVariantMode ? (
            !variantResult && !variantLoading && (
              <VariantInput disabled={false} onGenerate={handleVariantGenerate} />
            )
          ) : (
            <>
          {/* Prompt brief */}
          <textarea
            placeholder="需求描述（必填）：描述你想要的画面或视频..."
            value={promptBrief}
            onChange={(e) => setPromptBrief(e.target.value)}
            disabled={loading}
            rows={3}
            className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF] transition-all"
          />

          {/* Asset text (img modes) */}
          {isImgMode && (
            <textarea
              placeholder="素材描述（选填）：对参考图或素材的文字说明..."
              value={assetText}
              onChange={(e) => setAssetText(e.target.value)}
              disabled={loading}
              rows={2}
              className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF] transition-all"
            />
          )}

          {/* Asset upload (img modes) */}
          {isImgMode && (
            <div className="space-y-2">
              {assets.length > 0 && (
                <div className="flex gap-2 flex-wrap">
                  {assets.map((a) => (
                    <div key={a.id} className="relative w-16 h-16 rounded-lg overflow-hidden border border-gray-200 group">
                      {a.url ? (
                        <img src={a.url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full bg-gray-100 flex items-center justify-center text-xs text-gray-400">IMG</div>
                      )}
                      <button
                        onClick={() => handleRemoveAsset(a.id)}
                        className="absolute top-0 right-0 w-4 h-4 bg-red-500 text-white text-[8px] rounded-bl opacity-0 group-hover:opacity-100 transition-opacity"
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
                className={`w-full py-4 border-2 border-dashed rounded-xl text-center cursor-pointer transition-all duration-200 ${
                  dragOver ? 'border-[#0061FF] bg-blue-50/50' : 'border-gray-200 hover:border-[#0061FF]/30'
                }`}
              >
                <p className="text-xs text-gray-500">
                  {uploading ? '上传中...' : '拖拽或点击上传参考图'}
                </p>
                <p className="text-[10px] text-gray-400 mt-0.5">支持 JPG/PNG/WebP/GIF，最大 10MB</p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) handleUploadFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </div>
          )}

          {/* Generate button */}
          <button
            onClick={handleGenerate}
            disabled={loading || !promptBrief.trim()}
            className="w-full py-2 text-sm font-medium text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded-xl hover:shadow-md hover:scale-[1.02] active:scale-100 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:scale-100"
          >
            {loading ? '生成中...' : '生成 Prompt'}
          </button>
            </>
          )}

          {/* Variant streaming output */}
          {isVariantMode && variantStreamText && (
            <div className="p-2 bg-[#f0f4ff] rounded-lg">
              <p className="text-[10px] text-[#94a3b8] mb-0.5">生成中...</p>
              <pre className="text-xs text-[#64748b] whitespace-pre-wrap break-words font-sans">{variantStreamText}</pre>
            </div>
          )}

          {/* Variant thinking indicator */}
          {isVariantMode && variantLoading && !variantStreamText && (
            <div className="flex items-center gap-2 px-1 py-1">
              <div className="flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0061FF] animate-pulse" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#0061FF] animate-pulse" style={{ animationDelay: '0.2s' }} />
                <span className="w-1.5 h-1.5 rounded-full bg-[#0061FF] animate-pulse" style={{ animationDelay: '0.4s' }} />
              </div>
              <span className="text-xs text-[#94a3b8]">思考中...</span>
            </div>
          )}

          {/* Variant result: top bar + grid */}
          {isVariantMode && variantResult && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 pb-1 border-b border-gray-100">
                <span className="text-xs text-[#0061FF] font-medium bg-[#0061FF]/5 px-2 py-0.5 rounded">批量变体</span>
                <div className="flex-1" />
                <button
                  onClick={() => setLang('zh')}
                  className={`px-2 py-0.5 text-[10px] rounded ${
                    lang === 'zh' ? 'bg-gradient-to-r from-[#0061FF]/80 to-[#60EFFF]/80 text-white' : 'bg-gray-100 text-[#64748b]'
                  }`}
                >
                  中文
                </button>
                <button
                  onClick={() => setLang('en')}
                  className={`px-2 py-0.5 text-[10px] rounded ${
                    lang === 'en' ? 'bg-gradient-to-r from-[#0061FF]/80 to-[#60EFFF]/80 text-white' : 'bg-gray-100 text-[#64748b]'
                  }`}
                >
                  EN
                </button>
                <button
                  onClick={() => setVariantResult(null)}
                  className="px-2 py-0.5 text-[10px] text-[#64748b] border border-gray-200 rounded hover:bg-gray-50"
                >
                  重新生成
                </button>
              </div>
              <VariantGrid
                baseStyle={variantResult.baseStyle}
                params={variantResult.params}
                variants={variantResult.variants}
                lang={lang}
                mode={mode}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  // -- CONVERSATION MODE --
  return (
    <div className="flex flex-col h-full">
      {/* Top bar */}
      <div className="flex items-center gap-2 p-3 border-b border-gray-100 bg-white/90">
        <span className="text-xs text-[#0061FF] font-medium bg-[#0061FF]/5 px-2 py-0.5 rounded">
          {MODE_LABELS[mode].zh}
        </span>
        <div className="flex-1" />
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
          EN
        </button>
        <button
          onClick={handleNewConversation}
          className="px-2 py-0.5 text-xs text-[#64748b] border border-gray-200 rounded hover:bg-gray-50 transition-all"
        >
          新建
        </button>
      </div>

      {/* Message list */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.map((msg) => (
          <div key={msg.id} className={msg.role === 'user' ? 'flex justify-end' : ''}>
            {msg.role === 'user' ? (
              <div className="max-w-[85%] px-3 py-2 bg-gradient-to-r from-[#0061FF] to-[#60EFFF] text-white text-sm rounded-lg rounded-br-none">
                {msg.content_text}
              </div>
            ) : (
              <div className="space-y-2">
                {msg.content_json
                  ? renderResultCard(msg.content_json, msg.id)
                  : (
                    <div className="px-3 py-2 bg-[#f0f4ff] text-sm text-[#64748b] rounded-lg rounded-bl-none">
                      {msg.content_text || '(无内容)'}
                    </div>
                  )}
              </div>
            )}
          </div>
        ))}

        {/* Thinking indicator */}
        {loading && !streamText && (
          <div className="flex items-center gap-2 px-3 py-2">
            <div className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#0061FF] animate-pulse" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#0061FF] animate-pulse" style={{ animationDelay: '0.2s' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[#0061FF] animate-pulse" style={{ animationDelay: '0.4s' }} />
            </div>
            <span className="text-xs text-[#94a3b8]">思考中...</span>
          </div>
        )}

        {/* Streaming output */}
        {streamText && (
          <div className="p-2 bg-[#f0f4ff] rounded-lg">
            <p className="text-[10px] text-[#94a3b8] mb-0.5">生成中...</p>
            <pre className="text-xs text-[#64748b] whitespace-pre-wrap break-words font-sans">{streamText}</pre>
          </div>
        )}

        {/* SSE disconnect recovery */}
        {disconnected && conversationId && messages.every((m) => m.role === 'user') && !streamText && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg space-y-2">
            <p className="text-xs text-amber-700">连接中断，结果可能仍在后台生成中。</p>
            <button
              onClick={handleRecover}
              disabled={loading}
              className="w-full py-1.5 text-xs font-medium text-amber-700 border border-amber-300 rounded-lg hover:bg-amber-100 disabled:opacity-50"
            >
              {loading ? '加载中...' : '查看最新结果'}
            </button>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Bottom input area */}
      <div className="p-3 border-t border-gray-100 bg-white/90">
        {/* Quick action buttons */}
        <div className="flex flex-wrap gap-1 mb-2">
          {(() => {
            const lastAssistant = [...messages].reverse().find(m => m.role === 'assistant');
            const dynamic = lastAssistant?.content_json?.[lang]?.suggestions;
            const isVideo = mode === 'text2video' || mode === 'img2video';
            const staticActions: SuggestionItem[] = isVideo
              ? [
                  { label: '加强运镜', intent: 'enhance_camera' },
                  { label: '调整节奏', intent: 'adjust_pacing' },
                  { label: '增加转场', intent: 'add_transition' },
                ]
              : [
                  { label: '调整构图', intent: 'adjust_composition' },
                  { label: '增强质感', intent: 'enhance_texture' },
                  { label: '换一种风格', intent: 'change_style' },
                ];
            const actions = (dynamic && dynamic.length > 0) ? dynamic : staticActions;
            return (
              <>
                {actions.map((a) => (
                  <button
                    key={a.intent}
                    onClick={() => handleChat(a.label, a.intent)}
                    disabled={loading || !conversationId}
                    className="px-2 py-0.5 text-[10px] text-[#64748b] bg-[#f0f4ff] rounded-full hover:bg-blue-50 disabled:opacity-40"
                  >
                    {a.label}
                  </button>
                ))}
                <button
                  onClick={() => handleChat('换一版', 'regenerate_different')}
                  disabled={loading || !conversationId}
                  className="px-2 py-0.5 text-[10px] text-[#0061FF] bg-[#e0edff] rounded-full hover:bg-blue-100 disabled:opacity-40 font-medium"
                >
                  换一版
                </button>
              </>
            );
          })()}
        </div>
        {/* Chat input */}
        <div className="flex gap-2">
          <input
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleChat(chatInput);
              }
            }}
            placeholder="继续优化..."
            disabled={loading || !conversationId}
            className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF] transition-all disabled:opacity-40"
          />
          <button
            onClick={() => handleChat(chatInput)}
            disabled={loading || !chatInput.trim() || !conversationId}
            className="px-4 py-2 text-sm text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded-xl hover:shadow-md transition-all duration-200 disabled:opacity-50"
          >
            发送
          </button>
        </div>
      </div>
    </div>
  );
}
