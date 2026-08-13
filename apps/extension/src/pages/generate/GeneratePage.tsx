import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  GENERATION_MODES,
  MODE_LABELS,
  MSG_ACTIONS,
  normalizeGenerationMode,
  TEXT2IMG_SUB_MODE_LABELS,
} from '@aigc/shared';
import type { BilingualResult, ShotItem, SuggestionItem, Text2ImgSubMode } from '@aigc/shared';
import { resolveAssetPublicUrl, getApiKeyConfig } from '@/lib/config';
import { addFavorite, fetchArkServerHints } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';
import { useGeneration } from '@/contexts/GenerationContext';
import { shotImageUrlMapFromMessages, shotImageAssetIdsFromMessages } from '@/lib/assistant-message';
import { ShotPreviewImage } from '@/components/ShotPreviewImage';
import { useLanguage } from '@/contexts/LanguageContext';
import { PromptDiffModal } from '@/components/PromptDiffModal';
import { ComplianceCard } from '@/components/ComplianceCard';
import { VariantInput } from './VariantInput';
import { VariantGrid } from './VariantGrid';
import { useAssets } from './hooks/useAssets';
import { useVariant } from './hooks/useVariant';
import { useShotImages, shotPreviewKey } from './hooks/useShotImages';
import { useJimengFill } from './hooks/useJimengFill';

export function GeneratePage() {
  const { toast } = useToast();
  const gen = useGeneration();
  const navigate = useNavigate();
  const { lang, setLang } = useLanguage();

  // local-only input state
  const [promptBrief, setPromptBrief] = useState('');
  const [assetText, setAssetText] = useState('');
  const [chatInput, setChatInput] = useState('');

  // per-message favorite tracking
  const [favoritedMap, setFavoritedMap] = useState<Record<string, boolean>>({});
  const [favoritingId, setFavoritingId] = useState<string | null>(null);
  const [justFavorited, setJustFavorited] = useState<string | null>(null);
  const [diffPair, setDiffPair] = useState<{ oldText: string; newText: string; oldLabel: string; newLabel: string } | null>(null);

  // variant sub-mode
  const [subMode, setSubMode] = useState<Text2ImgSubMode>('standard');
  const [needsModel, setNeedsModel] = useState(false);

  // auto-scroll
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollToBottom = useCallback(() => {
    setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, []);

  // aliases from context
  const { loading, streamText, messages, conversationId, mode, disconnected, mergeAssistantShotImage, complianceLoading, complianceResult } = gen;
  const inConversation = conversationId !== null || messages.length > 0;

  const shotImageUrls = useMemo(() => shotImageUrlMapFromMessages(messages), [messages]);
  const shotImageAssetIds = useMemo(() => shotImageAssetIdsFromMessages(messages), [messages]);

  // hooks
  const {
    assets, assetPreviewUrls, messageAssetUrls, uploading, dragOver, setDragOver,
    fileInputRef, handleUploadFiles, handleRemoveAsset, handleDrop, resetAssets,
  } = useAssets(messages);
  const { variantLoading, variantStreamText, variantResult, pageContext, setPageContext, handleVariantGenerate, resetVariant } = useVariant(assets);
  const { shotImageLoading, handleGenerateShotImage } = useShotImages(conversationId, mergeAssistantShotImage);
  const { handleCopyMessage, handleFillMessage } = useJimengFill(mode, messages, assets, shotImageUrls, shotImageAssetIds);

  const isVariantMode = mode === 'image' && subMode === 'variant';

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

  // first-run: prompt to configure model if neither extension storage nor server .env has a key
  useEffect(() => {
    void (async () => {
      const cfg = await getApiKeyConfig();
      const localReady = Boolean((cfg.apiKey || /11434/.test(cfg.apiBaseUrl)) && cfg.apiModel);
      if (localReady) {
        setNeedsModel(false);
        return;
      }
      try {
        const h = await fetchArkServerHints();
        setNeedsModel(!(h.has_server_api_key && h.model));
      } catch {
        setNeedsModel(true);
      }
    })();
  }, []);

  // apply preset on mount
  useEffect(() => {
    fetchPageContext();
    chrome.storage.local.get('apply_preset', (preset) => {
      const p = preset.apply_preset;
      if (p) {
        gen.setMode(normalizeGenerationMode(p.mode));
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
    resetAssets();
  }, [gen, resetAssets]);

  const handleOpenInCanvas = useCallback(async (shots: ShotItem[]) => {
    const { useCanvasStore } = await import('@/pages/canvas/store/canvas-store');
    const store = useCanvasStore.getState();
    await store.archiveCurrentAndReset();
    shots.forEach((shot, i) => {
      const id = store.addShot({ x: 50 + (i % 4) * 280, y: 50 + Math.floor(i / 4) * 320 });
      store.updateShot(id, {
        shotNumber: shot.shot,
        scale: shot.scale,
        camera: shot.camera,
        description: shot.description,
        voiceover: shot.voiceover,
        sound: shot.sound,
        duration: shot.duration,
      });
    });
    const shotNodes = store.getShotNodes();
    const sorted = [...shotNodes].sort((a, b) =>
      (a.data as { shotNumber: number }).shotNumber - (b.data as { shotNumber: number }).shotNumber,
    );
    for (let i = 0; i < sorted.length - 1; i++) {
      store.onConnect({
        source: sorted[i].id,
        target: sorted[i + 1].id,
        sourceHandle: null,
        targetHandle: null,
      });
    }
    store.save();
    navigate('/canvas');
  }, [navigate]);

  const handleGenerate = useCallback(() => {
    if (needsModel) {
      toast('请先在设置里配置模型（API Key + Model，或使用 Ollama 预设）', 'error');
      navigate('/settings');
      return;
    }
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
  }, [promptBrief, assetText, assets, pageContext, gen, toast, needsModel, navigate]);

  const handleChat = useCallback((text: string, intent?: string) => {
    gen.chat(text, intent);
    setChatInput('');
  }, [gen]);

  const handleRecover = useCallback(async () => {
    await gen.recover();
    toast('已恢复最新结果', 'success');
  }, [gen, toast]);
  const handleFavoriteMessage = useCallback(async (messageId: string) => {
    if (favoritedMap[messageId] || favoritingId) return;
    setFavoritingId(messageId);
    try {
      await addFavorite(messageId);
      setFavoritedMap((prev) => ({ ...prev, [messageId]: true }));
      setJustFavorited(messageId);
      setTimeout(() => setJustFavorited(null), 500);
      toast('已收藏', 'success');
    } catch {
      toast('收藏失败', 'error');
    } finally {
      setFavoritingId(null);
    }
  }, [favoritedMap, favoritingId, toast]);

  // -- Render: result card for a single assistant message --
  const renderResultCard = (result: BilingualResult, messageId: string) => {
    const r = result[lang];
    const isFav = favoritedMap[messageId];
    const isFaving = favoritingId === messageId;
    const isVideo = mode === 'video';

    const assistantMsgs = messages.filter((m) => m.role === 'assistant' && m.content_json);
    const myIdx = assistantMsgs.findIndex((m) => m.id === messageId);
    const prevAssistant = myIdx > 0 ? assistantMsgs[myIdx - 1] : null;

    return (
      <div className="space-y-2 animate-fade-in-up">
        {/* Prompt / Overview */}
        <section
          className="p-3 rounded-[var(--radius-md)]"
          style={{ backgroundColor: 'var(--accent-subtle)' }}
        >
          <p className="text-[10px] font-semibold mb-1 tracking-wide uppercase" style={{ color: 'var(--accent-text)', fontFamily: 'var(--font-display)' }}>
            {r.shots && r.shots.length > 0
              ? (lang === 'zh' ? '总述' : 'Overview')
              : 'Prompt'}
          </p>
          <p className="text-[13px] whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text-primary)' }}>{r.prompt}</p>
        </section>

        {/* Storyboard shots */}
        {r.shots && r.shots.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold px-1 tracking-wide" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>
              {lang === 'zh' ? `分镜 (${r.shots.length})` : `Storyboard (${r.shots.length})`}
            </p>
            {r.shots.map((shot, idx) => {
              const sk = shotPreviewKey(messageId, shot.shot);
              return (
              <section
                key={shot.shot}
                className="p-3 rounded-[var(--radius-md)] stagger-child"
                style={{ backgroundColor: 'var(--violet-subtle)', border: '1px solid var(--border)', animationDelay: `${idx * 50}ms` }}
              >
                <div className="flex items-center gap-2 mb-1.5">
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
                <p className="text-[13px] whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                  {shot.description}
                </p>
                {shot.voiceover && (
                  <p className="text-[10px] mt-1.5 flex items-start gap-1" style={{ color: 'var(--violet-text)' }}>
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
                {isVideo && (
                  <div className="mt-2 flex flex-col gap-1.5">
                    <button
                      type="button"
                      disabled={shotImageLoading[sk]}
                      onClick={() => void handleGenerateShotImage(result, messageId, shot)}
                      className="self-start px-2.5 py-1 text-[10px] font-medium rounded-[var(--radius-sm)] disabled:opacity-50"
                      style={{ backgroundColor: 'var(--violet-subtle)', color: 'var(--violet-text)', border: '1px solid var(--border)' }}
                    >
                      {shotImageLoading[sk]
                        ? (lang === 'zh' ? '生成中...' : 'Generating...')
                        : (lang === 'zh' ? '生成画面' : 'Generate frame')}
                    </button>
                    {shotImageUrls[sk] && (
                      <div className="space-y-1">
                        <ShotPreviewImage
                          assetId={shotImageAssetIds[sk]}
                          urlFallback={shotImageUrls[sk]}
                          className="max-h-40 w-full rounded-[var(--radius-sm)] object-contain border border-[var(--border)] bg-[var(--surface-sunken)]"
                        />
                        <a
                          href={resolveAssetPublicUrl(shotImageUrls[sk]) ?? shotImageUrls[sk]}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-block text-[10px] hover:underline"
                          style={{ color: 'var(--accent-text)' }}
                        >
                          {lang === 'zh' ? '新窗口打开原图' : 'Open original'}
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );})}
          </div>
        )}

        {/* Negative */}
        {r.negative && (
          <section
            className="p-3 rounded-[var(--radius-md)]"
            style={{ backgroundColor: 'var(--rose-subtle)' }}
          >
            <p className="text-[10px] font-semibold mb-1 tracking-wide uppercase" style={{ color: 'var(--rose)', fontFamily: 'var(--font-display)' }}>{lang === 'zh' ? '不希望出现' : 'Negative'}</p>
            <p className="text-[13px] whitespace-pre-wrap" style={{ color: 'var(--text-primary)' }}>{r.negative}</p>
          </section>
        )}

        {/* Params */}
        {r.params && (
          <section
            className="p-3 rounded-[var(--radius-md)]"
            style={{ backgroundColor: 'var(--sage-subtle)' }}
          >
            <p className="text-[10px] font-semibold mb-1 tracking-wide uppercase" style={{ color: 'var(--sage)', fontFamily: 'var(--font-display)' }}>{lang === 'zh' ? '参数建议' : 'Params'}</p>
            <p className="text-[13px] whitespace-pre-wrap" style={{ color: 'var(--text-primary)' }}>{r.params}</p>
          </section>
        )}

        {/* Action buttons */}
        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={() => void handleFillMessage(result, messageId)}
            className="btn-gradient px-3 py-1.5 text-[11px] rounded-[var(--radius-sm)]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            填入即梦
          </button>
          <button
            type="button"
            onClick={() => void handleCopyMessage(result, messageId)}
            className="px-3 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
            style={{ color: 'var(--accent-text)', border: '1px solid var(--border)' }}
          >
            复制
          </button>
          {prevAssistant && prevAssistant.content_json && (
            <button
              type="button"
              onClick={() => {
                const prev = (prevAssistant.content_json as BilingualResult)[lang];
                setDiffPair({
                  oldText: prev.prompt + (prev.shots ? '\n\n' + prev.shots.map((s) => `[镜头${s.shot}] ${s.description}`).join('\n') : ''),
                  newText: r.prompt + (r.shots ? '\n\n' + r.shots.map((s) => `[镜头${s.shot}] ${s.description}`).join('\n') : ''),
                  oldLabel: `版本 ${myIdx}`,
                  newLabel: `版本 ${myIdx + 1}`,
                });
              }}
              className="px-3 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
              style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
            >
              对比
            </button>
          )}
          <button
            onClick={() => handleFavoriteMessage(messageId)}
            disabled={isFav || isFaving}
            className={`px-3 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)] disabled:opacity-50 ${justFavorited === messageId ? 'animate-favorite-pulse' : ''}`}
            style={{
              backgroundColor: isFav ? 'var(--amber-subtle)' : 'transparent',
              color: isFav ? 'var(--amber)' : 'var(--text-secondary)',
              border: `1px solid ${isFav ? 'var(--amber)' : 'var(--border)'}`,
            }}
          >
            {isFav ? '已收藏' : isFaving ? '...' : '收藏'}
          </button>
          {isVideo && r.shots && r.shots.length > 0 && (
            <button
              onClick={() => handleOpenInCanvas(r.shots!)}
              className="px-3 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
              style={{ color: 'var(--violet-text)', border: '1px solid var(--border)' }}
            >
              画布编辑
            </button>
          )}
        </div>
      </div>
    );
  };

  // -- INITIAL STATE: full input area --
  if (!inConversation) {
    return (
      <div className="flex flex-col h-full">
        <div className="flex-1 overflow-y-auto p-4 space-y-5" style={{ backgroundColor: 'var(--surface-raised)' }}>
          {needsModel && (
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="w-full text-left p-3 rounded-[var(--radius-md)] space-y-1"
              style={{ backgroundColor: 'var(--accent-subtle)', border: '1px solid var(--border)' }}
            >
              <p className="text-[13px] font-semibold" style={{ color: 'var(--accent-text)', fontFamily: 'var(--font-display)' }}>
                先配置模型再开始
              </p>
              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                打开设置 → API 配置：粘贴火山方舟 / OpenAI 兼容 Key，或点 Ollama 预设使用本机模型。
              </p>
            </button>
          )}
          {/* Mode selector */}
          {!variantResult && (
          <div className="flex gap-1 p-1 rounded-[var(--radius-md)]" style={{ backgroundColor: 'var(--surface-overlay)' }}>
            {GENERATION_MODES.map((m) => (
              <button
                key={m}
                onClick={() => { gen.setMode(m); if (m !== 'image') setSubMode('standard'); }}
                disabled={loading || variantLoading}
                className="flex-1 py-2 text-[12px] font-medium rounded-[var(--radius-sm)] transition-all duration-200"
                style={{
                  background: mode === m ? 'var(--theme-gradient)' : 'transparent',
                  color: mode === m ? '#fff' : 'var(--text-secondary)',
                  fontFamily: 'var(--font-display)',
                }}
              >
                {MODE_LABELS[m].zh}
              </button>
            ))}
          </div>
          )}

          {/* Sub-mode for images */}
          {mode === 'image' && !variantResult && (
            <div className="flex gap-1">
              {(Object.keys(TEXT2IMG_SUB_MODE_LABELS) as Text2ImgSubMode[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setSubMode(s)}
                  disabled={loading || variantLoading}
                  className="px-3 py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
                  style={{
                    backgroundColor: subMode === s ? 'var(--accent-subtle)' : 'transparent',
                    color: subMode === s ? 'var(--accent-text)' : 'var(--text-tertiary)',
                  }}
                >
                  {TEXT2IMG_SUB_MODE_LABELS[s]}
                </button>
              ))}
            </div>
          )}

          {/* Canvas entry for video mode */}
          {mode === 'video' && !variantResult && (
            <button
              onClick={() => navigate('/canvas')}
              className="w-full flex items-center gap-3 px-4 py-3.5 rounded-[var(--radius-md)] group animate-fade-in-up"
              style={{ backgroundColor: 'var(--surface-overlay)', border: '1px solid var(--border)' }}
            >
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                style={{ background: 'var(--theme-gradient)' }}
              >
                <svg className="w-3.5 h-3.5" style={{ color: '#fff' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 5a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1V5zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1V5zM4 15a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1H5a1 1 0 01-1-1v-4zm10 0a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
                </svg>
              </div>
              <div className="flex-1 text-left">
                <p className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}>画布模式</p>
                <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>可视化编排分镜，拖拽调整顺序</p>
              </div>
              <svg className="w-4 h-4 group-hover:translate-x-1 transition-transform duration-200" style={{ color: 'var(--text-tertiary)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          )}

          {/* Variant mode input */}
          {isVariantMode ? (
                !variantResult && !variantLoading && (
                  <VariantInput
                    disabled={false}
                    assets={assets}
                    assetPreviewUrls={assetPreviewUrls}
                    uploading={uploading}
                    onUploadFiles={handleUploadFiles}
                    onRemoveAsset={handleRemoveAsset}
                    onGenerate={handleVariantGenerate}
                  />
                )
              ) : (
                <>
          {/* Prompt brief */}
          <textarea
            placeholder="需求描述（必填）：描述你想要的画面或视频..."
            value={promptBrief}
            onChange={(e) => setPromptBrief(e.target.value)}
            disabled={loading}
            rows={4}
            className="w-full px-4 py-3 text-[13px] rounded-[var(--radius-md)] resize-none placeholder:text-[var(--text-tertiary)] leading-relaxed"
            style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
          />

          {/* Asset text */}
          <textarea
              placeholder="素材描述（选填）：对参考图或素材的文字说明..."
              value={assetText}
              onChange={(e) => setAssetText(e.target.value)}
              disabled={loading}
              rows={2}
              className="w-full px-4 py-3 text-[13px] rounded-[var(--radius-md)] resize-none placeholder:text-[var(--text-tertiary)] leading-relaxed"
              style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
            />

          {/* Asset upload */}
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
                        onClick={() => handleRemoveAsset(a.id)}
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
                className="w-full py-5 border-2 border-dashed rounded-[var(--radius-md)] text-center cursor-pointer transition-all duration-200"
                style={{
                  borderColor: dragOver ? 'var(--accent)' : 'var(--border)',
                  backgroundColor: dragOver ? 'var(--accent-subtle)' : 'transparent',
                }}
              >
                <p className="text-[12px]" style={{ color: 'var(--text-secondary)' }}>
                  {uploading ? '上传中...' : '拖拽或点击上传参考图'}
                </p>
                <p className="text-[10px] mt-1" style={{ color: 'var(--text-tertiary)' }}>支持 JPG/PNG/WebP/GIF，最大 10MB</p>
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

          {/* Generate button */}
          <button
            onClick={handleGenerate}
            disabled={loading || !promptBrief.trim()}
            className="btn-gradient w-full py-3 text-[14px] rounded-[var(--radius-md)] disabled:opacity-40 disabled:cursor-not-allowed"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {loading ? '生成中...' : '生成 Prompt'}
          </button>
                </>
              )}

          {/* Variant streaming output */}
          {isVariantMode && variantStreamText && (
            <div className="p-3 rounded-[var(--radius-md)]" style={{ backgroundColor: 'var(--surface-overlay)' }}>
              <p className="text-[10px] mb-1" style={{ color: 'var(--text-tertiary)' }}>生成中...</p>
              <pre className="text-[12px] whitespace-pre-wrap break-words font-[var(--font-body)]" style={{ color: 'var(--text-secondary)' }}>{variantStreamText}</pre>
            </div>
          )}

          {/* Variant thinking indicator */}
          {isVariantMode && variantLoading && !variantStreamText && (
            <div className="flex items-center gap-3 px-1 py-2 animate-fade-in">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ background: 'var(--theme-gradient)', animation: 'pulse-dot 1.2s ease-in-out infinite' }} />
                <span className="w-2 h-2 rounded-full" style={{ background: 'var(--theme-gradient)', animation: 'pulse-dot 1.2s ease-in-out infinite 0.2s' }} />
                <span className="w-2 h-2 rounded-full" style={{ background: 'var(--theme-gradient)', animation: 'pulse-dot 1.2s ease-in-out infinite 0.4s' }} />
              </div>
              <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>思考中...</span>
            </div>
          )}

          {/* Variant result */}
          {isVariantMode && variantResult && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 pb-2" style={{ borderBottom: '1px solid var(--border)' }}>
                <span
                  className="text-[11px] font-semibold px-2.5 py-1 rounded-[var(--radius-sm)]"
                  style={{ backgroundColor: 'var(--accent-subtle)', color: 'var(--accent-text)', fontFamily: 'var(--font-display)' }}
                >
                  批量变体
                </span>
                <div className="flex-1" />
                <button
                  onClick={() => setLang('zh')}
                  className="px-2 py-0.5 text-[10px] font-medium rounded-[var(--radius-sm)]"
                  style={{ background: lang === 'zh' ? 'var(--theme-gradient)' : 'var(--surface-overlay)', color: lang === 'zh' ? '#fff' : 'var(--text-secondary)' }}
                >
                  中文
                </button>
                <button
                  onClick={() => setLang('en')}
                  className="px-2 py-0.5 text-[10px] font-medium rounded-[var(--radius-sm)]"
                  style={{ background: lang === 'en' ? 'var(--theme-gradient)' : 'var(--surface-overlay)', color: lang === 'en' ? '#fff' : 'var(--text-secondary)' }}
                >
                  EN
                </button>
                <button
                  onClick={() => resetVariant()}
                  className="px-2.5 py-1 text-[10px] font-medium rounded-[var(--radius-sm)]"
                  style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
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
      <div
        className="flex items-center gap-2 px-4 py-3"
        style={{ borderBottom: '1px solid var(--border)', backgroundColor: 'var(--surface-raised)' }}
      >
        <span
          className="text-[11px] font-semibold px-2.5 py-1 rounded-[var(--radius-sm)]"
          style={{ background: 'var(--theme-gradient)', color: '#fff', fontFamily: 'var(--font-display)' }}
        >
          {MODE_LABELS[mode].zh}
        </span>
        <div className="flex-1" />
        <button
          onClick={() => setLang('zh')}
          className="px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
          style={{ background: lang === 'zh' ? 'var(--theme-gradient)' : 'var(--surface-overlay)', color: lang === 'zh' ? '#fff' : 'var(--text-secondary)' }}
        >
          中文
        </button>
        <button
          onClick={() => setLang('en')}
          className="px-2 py-0.5 text-[11px] font-medium rounded-[var(--radius-sm)]"
          style={{ background: lang === 'en' ? 'var(--theme-gradient)' : 'var(--surface-overlay)', color: lang === 'en' ? '#fff' : 'var(--text-secondary)' }}
        >
          EN
        </button>
        <button
          onClick={handleNewConversation}
          className="px-2.5 py-1 text-[11px] font-medium rounded-[var(--radius-sm)]"
          style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
        >
          新建
        </button>
      </div>

      {/* Message list */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((msg) => (
          <div key={msg.id} className={msg.role === 'user' ? 'flex justify-end' : ''}>
            {msg.role === 'user' ? (
              <div className="max-w-[85%] flex flex-col items-end gap-1.5">
                {(() => {
                  const j = msg.content_json as { asset_ids?: string[] } | null;
                  const aids = j?.asset_ids;
                  if (!aids?.length) return null;
                  return (
                    <div className="flex gap-1 flex-wrap justify-end">
                      {aids.map((aid) => {
                        const src = assetPreviewUrls[aid] ?? messageAssetUrls[aid];
                        return (
                          <div
                            key={aid}
                            className="w-14 h-14 rounded-[var(--radius-sm)] overflow-hidden shrink-0"
                            style={{ border: '1px solid var(--border)', backgroundColor: 'var(--surface-sunken)' }}
                          >
                            {src ? (
                              <img src={src} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[10px]" style={{ color: 'var(--text-tertiary)' }}>
                                ...
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
                <div
                  className="px-3 py-2.5 text-[13px] rounded-[var(--radius-md)] rounded-br-none"
                  style={{ background: 'var(--theme-gradient)', color: '#fff' }}
                >
                  {msg.content_text}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {msg.content_json
                  ? renderResultCard(msg.content_json, msg.id)
                  : (
                    <div
                      className="px-3 py-2.5 text-[13px] rounded-[var(--radius-md)] rounded-bl-none"
                      style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-secondary)' }}
                    >
                      {msg.content_text || '(无内容)'}
                    </div>
                  )}
              </div>
            )}
          </div>
        ))}

        {/* Thinking indicator */}
        {loading && !streamText && (
          <div className="flex items-center gap-3 px-3 py-3 animate-fade-in">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--theme-gradient)', animation: 'pulse-dot 1.2s ease-in-out infinite' }} />
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--theme-gradient)', animation: 'pulse-dot 1.2s ease-in-out infinite 0.2s' }} />
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--theme-gradient)', animation: 'pulse-dot 1.2s ease-in-out infinite 0.4s' }} />
            </div>
            <span className="text-[12px]" style={{ color: 'var(--text-tertiary)' }}>思考中...</span>
          </div>
        )}

        {/* Streaming output */}
        {streamText && (
          <div className="p-3 rounded-[var(--radius-md)]" style={{ backgroundColor: 'var(--surface-overlay)' }}>
            <p className="text-[10px] mb-1" style={{ color: 'var(--text-tertiary)' }}>生成中...</p>
            <pre className="text-[12px] whitespace-pre-wrap break-words font-[var(--font-body)]" style={{ color: 'var(--text-secondary)' }}>{streamText}</pre>
          </div>
        )}

        {/* SSE disconnect recovery */}
        {disconnected && conversationId && messages.every((m) => m.role === 'user') && !streamText && (
          <div className="p-3 rounded-[var(--radius-md)] space-y-2" style={{ backgroundColor: 'var(--amber-subtle)', border: '1px solid var(--border)' }}>
            <p className="text-[12px]" style={{ color: 'var(--amber)' }}>连接中断，结果可能仍在后台生成中。</p>
            <button
              onClick={handleRecover}
              disabled={loading}
              className="w-full py-2 text-[12px] font-medium rounded-[var(--radius-sm)] disabled:opacity-50"
              style={{ color: 'var(--amber)', border: '1px solid var(--amber)' }}
            >
              {loading ? '加载中...' : '查看最新结果'}
            </button>
          </div>
        )}

        {/* Compliance review */}
        {(complianceLoading || complianceResult) && (
          <div className="px-4 py-2">
            <ComplianceCard
              result={complianceResult!}
              loading={complianceLoading}
            />
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Bottom input area */}
      <div className="p-3" style={{ borderTop: '1px solid var(--border)', backgroundColor: 'var(--surface-raised)' }}>
        {/* Quick action buttons */}
        <div className="flex flex-wrap gap-1.5 mb-2">
          {(() => {
            const lastAssistant = [...messages].reverse().find(m => m.role === 'assistant');
            const dynamic = lastAssistant?.content_json?.[lang]?.suggestions;
            const isVideo = mode === 'video';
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
                    className="px-2.5 py-1 text-[10px] font-medium rounded-full disabled:opacity-40"
                    style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-secondary)' }}
                  >
                    {a.label}
                  </button>
                ))}
                  <button
                  onClick={() => handleChat('换一版', 'regenerate_different')}
                  disabled={loading || !conversationId}
                  className="btn-gradient px-2.5 py-1 text-[10px] rounded-full disabled:opacity-40"
                  style={{ fontFamily: 'var(--font-display)' }}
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
            className="flex-1 px-3 py-2 text-[13px] rounded-[var(--radius-md)] disabled:opacity-40 placeholder:text-[var(--text-tertiary)]"
            style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
          />
          <button
            onClick={() => handleChat(chatInput)}
            disabled={loading || !chatInput.trim() || !conversationId}
            className="btn-gradient px-4 py-2 text-[13px] rounded-[var(--radius-md)] disabled:opacity-40"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            发送
          </button>
        </div>
      </div>

      {diffPair && (
        <PromptDiffModal
          oldText={diffPair.oldText}
          newText={diffPair.newText}
          oldLabel={diffPair.oldLabel}
          newLabel={diffPair.newLabel}
          onClose={() => setDiffPair(null)}
        />
      )}
    </div>
  );
}
