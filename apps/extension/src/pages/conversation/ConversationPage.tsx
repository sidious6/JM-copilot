import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { MSG_ACTIONS, normalizeGenerationMode } from '@aigc/shared';
import type { BilingualResult, GenerationMode, SSEEvent, VariantItem, ShotItem } from '@aigc/shared';
import {
  fetchMessages,
  fetchConversation,
  continueChat,
  addFavorite,
  getAssetUrl,
  generateStoryboardImage,
  patchMessageShotImages,
  getAuthHeadersForImageFetch,
} from '@/lib/api';
import type { MessageItem } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';
import {
  mergeAssistantShotImageIntoMessages,
  shotImageUrlMapFromMessages,
  shotImageAssetIdsFromMessages,
} from '@/lib/assistant-message';
import { resolveAssetPublicUrl, getCopilotBackendUrlSync } from '@/lib/config';
import {
  appendNegativeParamsForCopy,
  buildJimengPromptAndImageUrls,
  encodeImagePayloadForMessaging,
  fetchJimengReferenceBuffers,
} from '@/lib/jimeng-fill';
import { resolveJimengTabId, sendMessageToJimengTab } from '@/lib/jimeng-tab';
import { ShotPreviewImage } from '@/components/ShotPreviewImage';
import { useLanguage } from '@/contexts/LanguageContext';
import { PromptDiffModal } from '@/components/PromptDiffModal';

export function ConversationPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { lang, setLang } = useLanguage();

  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [shotImageLoading, setShotImageLoading] = useState<Record<string, boolean>>({});
  const [convMode, setConvMode] = useState<GenerationMode>('image');

  // chat
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [diffPair, setDiffPair] = useState<{ oldText: string; newText: string; oldLabel: string; newLabel: string } | null>(null);

  // asset url cache: assetId -> url
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});

  const shotImageUrls = useMemo(() => shotImageUrlMapFromMessages(messages), [messages]);
  const shotImageAssetIds = useMemo(() => shotImageAssetIdsFromMessages(messages), [messages]);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([fetchConversation(id), fetchMessages(id)])
      .then(([conv, res]) => {
        setConvMode(normalizeGenerationMode(conv.mode));
        setMessages(res.messages);
        const allAssetIds: string[] = [];
        for (const m of res.messages) {
          if (m.role === 'user' && m.content_json) {
            const json = m.content_json as unknown as { asset_ids?: string[] };
            if (json.asset_ids) allAssetIds.push(...json.asset_ids);
          }
        }
        if (allAssetIds.length > 0) {
          Promise.all(
            allAssetIds.map(async (aid) => {
              const url = await getAssetUrl(aid).catch(() => null);
              return [aid, url] as const;
            }),
          ).then((pairs) => {
            const map: Record<string, string> = {};
            for (const [aid, url] of pairs) {
              if (url) map[aid] = url;
            }
            setAssetUrls(map);
          });
        }
      })
      .catch(() => toast('加载消息失败', 'error'))
      .finally(() => setLoading(false));
  }, [id, toast]);

  const handleChat = useCallback((text: string, intent?: string) => {
    if (!id || !text.trim()) return;
    setChatLoading(true);
    setStreamText('');

    continueChat(
      id,
      text.trim(),
      intent,
      (event: SSEEvent) => {
        switch (event.type) {
          case 'message.delta':
            setStreamText((prev) => prev + event.delta);
            break;
          case 'message.end':
            setMessages((prev) => [
              ...prev,
              {
                id: event.message_id,
                role: 'assistant',
                content_text: '',
                content_json: event.result,
                created_at: new Date().toISOString(),
              },
            ]);
            setStreamText('');
            break;
          case 'error':
            toast(event.message || '对话失败', 'error');
            setChatLoading(false);
            break;
        }
      },
      () => {
        setChatLoading(false);
        setChatInput('');
      },
      (err) => {
        toast(err, 'error');
        setChatLoading(false);
      },
    );

    // 先将 user 消息追加到列表
    setMessages((prev) => [
      ...prev,
      {
        id: `temp-${Date.now()}`,
        role: 'user',
        content_text: text.trim(),
        content_json: null,
        created_at: new Date().toISOString(),
      },
    ]);
  }, [id, toast]);

  const shotPreviewKey = (messageId: string, shotNo: number) => `${messageId}-${shotNo}`;

  const handleGenerateShotImage = useCallback(
    async (contentJson: BilingualResult, messageId: string, shot: ShotItem) => {
      if (!id) return;
      const key = shotPreviewKey(messageId, shot.shot);
      setShotImageLoading((p) => ({ ...p, [key]: true }));
      try {
        const { image_url, asset_id } = await generateStoryboardImage({
          shot,
          lang,
          overall_prompt: contentJson[lang].prompt,
        });
        await patchMessageShotImages(id, messageId, {
          shot_image_urls: { [String(shot.shot)]: image_url },
          shot_image_asset_ids: asset_id ? { [String(shot.shot)]: asset_id } : undefined,
        });
        setMessages((prev) =>
          mergeAssistantShotImageIntoMessages(prev, messageId, shot.shot, image_url, asset_id),
        );
        toast(lang === 'zh' ? '分镜图已生成' : 'Keyframe generated', 'success');
      } catch (e) {
        toast(e instanceof Error ? e.message : '生成失败', 'error');
      } finally {
        setShotImageLoading((p) => ({ ...p, [key]: false }));
      }
    },
    [id, lang, toast],
  );

  const prepareJimengPayload = useCallback(
    async (result: BilingualResult, assistantMessageId: string) => {
      const built = await buildJimengPromptAndImageUrls({
        result,
        lang,
        assistantMessageId,
        mode: convMode,
        messages,
        assets: [],
        shotImageUrls,
        shotImageAssetIds,
      });
      return { fullPrompt: built.fullPrompt, referenceImageItems: built.referenceImageItems, r: built.r };
    },
    [lang, convMode, messages, shotImageUrls, shotImageAssetIds],
  );

  const handleCopy = useCallback(
    async (result: BilingualResult, assistantMessageId: string) => {
      try {
        const { fullPrompt, r } = await prepareJimengPayload(result, assistantMessageId);
        const isZh = lang === 'zh';
        const text = appendNegativeParamsForCopy(fullPrompt, r, isZh);
        await navigator.clipboard.writeText(text);
        toast('已复制', 'success');
      } catch {
        toast('复制失败', 'error');
      }
    },
    [lang, toast, prepareJimengPayload],
  );

  const handleFill = useCallback(
    async (result: BilingualResult, assistantMessageId: string) => {
      const { fullPrompt, referenceImageItems, r } = await prepareJimengPayload(result, assistantMessageId);
      const isZh = lang === 'zh';

      const tabId = await resolveJimengTabId();
      if (!tabId) {
        toast(lang === 'zh' ? '请先打开即梦创作页（jimeng.jianying.com）' : 'Open the Jimeng tab first', 'error');
        return;
      }

      const doFillPrompt = () => {
        void sendMessageToJimengTab(tabId, {
          action: MSG_ACTIONS.FILL_PROMPT,
          payload: { mode: convMode, prompt: fullPrompt, negative: r.negative, params: r.params },
        })
          .then((response) => {
            const ok = (response as { success?: boolean })?.success;
            if (ok) {
              toast('已填入即梦', 'success');
            } else {
              const fallback = appendNegativeParamsForCopy(fullPrompt, r, isZh);
              navigator.clipboard.writeText(fallback).then(() => {
                toast('填入失败，已复制到剪贴板，请手动粘贴到即梦输入框', 'info');
              });
            }
          })
          .catch(() => {
            const fallback = appendNegativeParamsForCopy(fullPrompt, r, isZh);
            navigator.clipboard.writeText(fallback).then(() => {
              toast('填入失败，已复制到剪贴板，请手动粘贴到即梦输入框', 'info');
            });
          });
      };

      if (referenceImageItems.length === 0) {
        doFillPrompt();
        return;
      }

      const apiBase = getCopilotBackendUrlSync();
      try {
        const fetch_headers = await getAuthHeadersForImageFetch();
        const buffers = await fetchJimengReferenceBuffers(referenceImageItems, apiBase, fetch_headers);
        const inj = (await sendMessageToJimengTab(tabId, {
          action: MSG_ACTIONS.INJECT_REFERENCE_BLOBS,
          payload: { encoding: 'base64' as const, items: encodeImagePayloadForMessaging(buffers) },
        })) as { success?: boolean; error?: string };
        if (!inj?.success) {
          if (inj?.error === 'REFERENCE_INPUT_NOT_FOUND') {
            toast('未找到即梦参考图区域，仅填入文字', 'info');
          } else if (inj?.error) {
            toast(
              lang === 'zh'
                ? `参考图注入失败：${inj.error}（将仅填入文字）`
                : `Reference inject failed: ${inj.error} (text only)`,
              'info',
            );
          }
        }
        setTimeout(doFillPrompt, inj?.success ? 400 : 0);
      } catch (e) {
        toast(
          lang === 'zh'
            ? `参考图拉取失败：${e instanceof Error ? e.message : String(e)}（将仅填入文字）`
            : `Fetch failed: ${e instanceof Error ? e.message : String(e)}`,
          'info',
        );
        setTimeout(doFillPrompt, 0);
      }
    },
    [lang, toast, convMode, prepareJimengPayload],
  );

  const handleCopyVariant = useCallback((v: VariantItem) => {
    const r = v[lang];
    const text = [r.prompt, r.negative ? `\n不希望出现：${r.negative}` : ''].filter(Boolean).join('');
    navigator.clipboard.writeText(text).then(() => toast('已复制', 'success'));
  }, [lang, toast]);

  const handleFillVariant = useCallback((v: VariantItem) => {
    const r = v[lang];
    chrome.runtime.sendMessage(
      { action: MSG_ACTIONS.FILL_PROMPT, payload: { mode: 'image', prompt: r.prompt, negative: r.negative, params: '' } },
      (response) => {
        if (response?.success) {
          toast('已填入即梦', 'success');
        } else {
          navigator.clipboard.writeText(r.prompt).then(() => {
            toast('填入失败，已复制到剪贴板，请手动粘贴到即梦输入框', 'info');
          });
        }
      },
    );
  }, [lang, toast]);

  const handleFavorite = useCallback(async (messageId: string) => {
    try {
      await addFavorite(messageId);
      toast('已收藏', 'success');
    } catch {
      toast('收藏失败', 'error');
    }
  }, [toast]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full" style={{ backgroundColor: 'var(--surface-raised)' }}>
        <div className="w-5 h-5 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: 'var(--theme-from)', borderTopColor: 'transparent' }} />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* 顶栏 */}
      <div className="flex items-center gap-2 p-3">
        <button
          onClick={() => navigate('/history')}
          className="text-[11px] font-medium"
          style={{ color: 'var(--accent-text)' }}
        >
          返回历史
        </button>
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
      </div>

      {/* 消息列表 */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {messages.map((msg) => (
          <div key={msg.id} className={`${msg.role === 'user' ? 'flex justify-end' : ''}`}>
            {msg.role === 'user' ? (
              <div className="max-w-[85%] space-y-1">
                {/* 参考图缩略图 */}
                {(() => {
                  const json = msg.content_json as unknown as { asset_ids?: string[] } | null;
                  const ids = json?.asset_ids;
                  if (!ids || ids.length === 0) return null;
                  return (
                    <div className="flex gap-1 justify-end">
                      {ids.map((aid) => (
                        <div key={aid} className="w-12 h-12 rounded-[var(--radius-sm)] overflow-hidden" style={{ border: '1px solid var(--border)' }}>
                          {assetUrls[aid] ? (
                            <img src={assetUrls[aid]} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[8px]" style={{ backgroundColor: 'var(--surface-sunken)', color: 'var(--text-tertiary)' }}>IMG</div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()}
                <div className="px-3 py-2 text-[13px] rounded-[var(--radius-md)] rounded-br-none" style={{ background: 'var(--theme-gradient)', color: '#fff' }}>
                  {msg.content_text}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {msg.content_json ? (
                  <>
                    {/* 结构化结果 */}
                    <section className="p-3 rounded-[var(--radius-sm)]" style={{ backgroundColor: 'var(--accent-subtle)' }}>
                      <p className="text-[10px] font-semibold mb-1 tracking-wide uppercase" style={{ color: 'var(--accent-text)', fontFamily: 'var(--font-display)' }}>
                        {msg.content_json[lang].shots && msg.content_json[lang].shots!.length > 0
                          ? (lang === 'zh' ? '总述' : 'Overview')
                          : 'Prompt'}
                      </p>
                      <p className="text-[12px] whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text-primary)' }}>{msg.content_json[lang].prompt}</p>
                    </section>
                    {/* 分镜卡片 */}
                    {msg.content_json[lang].shots && msg.content_json[lang].shots!.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-semibold px-0.5 tracking-wide" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>
                          {lang === 'zh' ? `分镜 (${msg.content_json[lang].shots!.length})` : `Storyboard (${msg.content_json[lang].shots!.length})`}
                        </p>
                        {msg.content_json[lang].shots!.map((shot) => {
                          const sk = shotPreviewKey(msg.id, shot.shot);
                          return (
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
                            <p className="text-[12px] whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text-primary)' }}>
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
                            <div className="mt-1.5 flex flex-col gap-1">
                              <button
                                type="button"
                                disabled={shotImageLoading[sk]}
                                onClick={() => void handleGenerateShotImage(msg.content_json!, msg.id, shot)}
                                className="self-start px-2.5 py-1 text-[9px] font-medium rounded-[var(--radius-sm)] disabled:opacity-50"
                                style={{ color: 'var(--violet-text)', border: '1px solid var(--border)' }}
                              >
                                {shotImageLoading[sk]
                                  ? (lang === 'zh' ? '生成中…' : 'Generating…')
                                  : (lang === 'zh' ? '生成画面' : 'Generate frame')}
                              </button>
                              {shotImageUrls[sk] && (
                                <div className="space-y-1">
                                  <ShotPreviewImage
                                    assetId={shotImageAssetIds[sk]}
                                    urlFallback={shotImageUrls[sk]}
                                    className="max-h-40 w-full rounded border border-violet-100 object-contain bg-white/50"
                                  />
                                  <a
                                    href={resolveAssetPublicUrl(shotImageUrls[sk]) ?? shotImageUrls[sk]}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-block text-[9px]"
                                    style={{ color: 'var(--accent-text)' }}
                                  >
                                    {lang === 'zh' ? '新窗口打开原图' : 'Open original'}
                                  </a>
                                </div>
                              )}
                            </div>
                          </section>
                        );})}
                      </div>
                    )}
                    {msg.content_json[lang].negative && (
                      <section className="p-3 rounded-[var(--radius-sm)]" style={{ backgroundColor: 'var(--rose-subtle)' }}>
                        <p className="text-[10px] font-semibold mb-1 tracking-wide uppercase" style={{ color: 'var(--rose)', fontFamily: 'var(--font-display)' }}>{lang === 'zh' ? '不希望出现' : 'Negative'}</p>
                        <p className="text-[12px] whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text-primary)' }}>{msg.content_json[lang].negative}</p>
                      </section>
                    )}
                    {msg.content_json[lang].params && (
                      <section className="p-3 rounded-[var(--radius-sm)]" style={{ backgroundColor: 'var(--sage-subtle)' }}>
                        <p className="text-[10px] font-semibold mb-1 tracking-wide uppercase" style={{ color: 'var(--sage)', fontFamily: 'var(--font-display)' }}>{lang === 'zh' ? '参数建议' : 'Params'}</p>
                        <p className="text-[12px] whitespace-pre-wrap leading-relaxed" style={{ color: 'var(--text-primary)' }}>{msg.content_json[lang].params}</p>
                      </section>
                    )}
                    {/* 变体列表 */}
                    {msg.content_json[lang].variants && msg.content_json[lang].variants!.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-semibold px-0.5 tracking-wide" style={{ color: 'var(--text-tertiary)', fontFamily: 'var(--font-display)' }}>
                          {lang === 'zh' ? `变体 (${msg.content_json[lang].variants!.length})` : `Variants (${msg.content_json[lang].variants!.length})`}
                        </p>
                        {msg.content_json[lang].variants!.map((v, i) => (
                          <section key={i} className="p-2.5 rounded-[var(--radius-sm)]" style={{ backgroundColor: 'var(--violet-subtle)', border: '1px solid var(--border)' }}>
                            <div className="flex items-center gap-2 mb-1">
                              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full text-[9px] font-bold" style={{ backgroundColor: 'var(--violet)', color: 'var(--text-inverse)' }}>{i + 1}</span>
                              <span className="text-[10px] font-semibold" style={{ color: 'var(--violet-text)', fontFamily: 'var(--font-display)' }}>{v.label}</span>
                            </div>
                            <p className="text-[12px] whitespace-pre-wrap leading-relaxed mb-1.5" style={{ color: 'var(--text-primary)' }}>{v[lang].prompt}</p>
                            {v[lang].negative && (
                              <p className="text-[10px] mb-1.5" style={{ color: 'var(--rose)' }}>
                                <span className="font-medium">{lang === 'zh' ? '不希望出现：' : 'Negative: '}</span>
                                {v[lang].negative}
                              </p>
                            )}
                            <div className="flex gap-2 mt-1.5">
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
                        ))}
                      </div>
                    )}
                    {/* 操作 */}
                    <div className="flex gap-2">
                      <button
                        onClick={() => void handleFill(msg.content_json!, msg.id)}
                        className="btn-gradient px-3 py-1.5 text-[10px] rounded-[var(--radius-sm)]"
                      >
                        填入即梦
                      </button>
                      <button
                        onClick={() => void handleCopy(msg.content_json!, msg.id)}
                        className="px-3 py-1.5 text-[10px] font-medium rounded-[var(--radius-sm)]"
                        style={{ color: 'var(--accent-text)', border: '1px solid var(--border)' }}
                      >
                        复制
                      </button>
                      {(() => {
                        const asstMsgs = messages.filter((m) => m.role === 'assistant' && m.content_json);
                        const myIdx = asstMsgs.findIndex((m) => m.id === msg.id);
                        const prev = myIdx > 0 ? asstMsgs[myIdx - 1] : null;
                        if (!prev || !prev.content_json) return null;
                        return (
                          <button
                            onClick={() => {
                              const prevR = (prev.content_json as BilingualResult)[lang];
                              const curR = (msg.content_json as BilingualResult)[lang];
                              setDiffPair({
                                oldText: prevR.prompt + (prevR.shots ? '\n\n' + prevR.shots.map((s) => `[镜头${s.shot}] ${s.description}`).join('\n') : ''),
                                newText: curR.prompt + (curR.shots ? '\n\n' + curR.shots.map((s) => `[镜头${s.shot}] ${s.description}`).join('\n') : ''),
                                oldLabel: `版本 ${myIdx}`,
                                newLabel: `版本 ${myIdx + 1}`,
                              });
                            }}
                            className="px-3 py-1.5 text-[10px] font-medium rounded-[var(--radius-sm)]"
                            style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
                          >
                            对比
                          </button>
                        );
                      })()}
                      <button
                        onClick={() => handleFavorite(msg.id)}
                        className="px-3 py-1.5 text-[10px] font-medium rounded-[var(--radius-sm)]"
                        style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
                      >
                        收藏
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="px-3 py-2 text-[13px] rounded-[var(--radius-md)] rounded-bl-none" style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-secondary)' }}>
                    {msg.content_text || '(无内容)'}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {/* 流式输出 */}
        {streamText && (
          <div className="p-3 rounded-[var(--radius-md)]" style={{ backgroundColor: 'var(--surface-overlay)' }}>
            <p className="text-[10px] mb-1" style={{ color: 'var(--text-tertiary)' }}>生成中...</p>
            <pre className="text-[12px] whitespace-pre-wrap break-words font-sans" style={{ color: 'var(--text-secondary)' }}>{streamText}</pre>
          </div>
        )}
      </div>

      {/* 对话输入 */}
      <div className="p-3">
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
            disabled={chatLoading}
            className="flex-1 px-3 py-2 text-[13px] rounded-[var(--radius-md)] disabled:opacity-40 placeholder:text-[var(--text-tertiary)]"
            style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}
          />
          <button
            onClick={() => handleChat(chatInput)}
            disabled={chatLoading || !chatInput.trim()}
            className="btn-gradient px-4 py-2 text-[13px] rounded-[var(--radius-md)] disabled:opacity-40"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            发送
          </button>
        </div>
        {/* 快捷按钮 */}
        <div className="flex flex-wrap gap-1 mt-2">
          {[
            { label: '更电影感', intent: 'more_cinematic' },
            { label: '更写实', intent: 'more_realistic' },
            { label: '更简洁', intent: 'more_concise' },
            { label: '加强运镜', intent: 'enhance_camera' },
          ].map((a) => (
            <button
              key={a.intent}
              onClick={() => handleChat(a.label, a.intent)}
              disabled={chatLoading}
              className="px-2.5 py-1 text-[10px] font-medium rounded-full disabled:opacity-40"
              style={{ color: 'var(--text-secondary)', backgroundColor: 'var(--surface-overlay)' }}
            >
              {a.label}
            </button>
          ))}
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
