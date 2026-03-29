import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { MSG_ACTIONS } from '@aigc/shared';
import type { BilingualResult, SSEEvent, VariantItem } from '@aigc/shared';
import { fetchMessages, continueChat, addFavorite, getAssetUrl } from '@/lib/api';
import type { MessageItem } from '@/lib/api';
import { useToast } from '@/contexts/ToastContext';

type Lang = 'zh' | 'en';

export function ConversationPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [lang, setLang] = useState<Lang>('zh');

  // chat
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [streamText, setStreamText] = useState('');

  // asset url cache: assetId -> url
  const [assetUrls, setAssetUrls] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchMessages(id)
      .then((res) => {
        setMessages(res.messages);
        // 收集所有 user message 中的 asset_ids
        const allAssetIds: string[] = [];
        for (const m of res.messages) {
          if (m.role === 'user' && m.content_json) {
            const json = m.content_json as unknown as { asset_ids?: string[] };
            if (json.asset_ids) allAssetIds.push(...json.asset_ids);
          }
        }
        // 批量获取签名 URL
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

  const handleCopy = useCallback((result: BilingualResult) => {
    navigator.clipboard.writeText(buildCopyText(result[lang])).then(() => toast('已复制', 'success'));
  }, [lang, toast, buildCopyText]);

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
          navigator.clipboard.writeText(buildCopyText(r)).then(() => {
            toast('填入失败，已复制到剪贴板，请手动粘贴到即梦输入框', 'info');
          });
        }
      },
    );
  }, [lang, toast, buildCopyText, formatShotsText]);

  const handleCopyVariant = useCallback((v: VariantItem) => {
    const r = v[lang];
    const text = [r.prompt, r.negative ? `\n不希望出现：${r.negative}` : ''].filter(Boolean).join('');
    navigator.clipboard.writeText(text).then(() => toast('已复制', 'success'));
  }, [lang, toast]);

  const handleFillVariant = useCallback((v: VariantItem) => {
    const r = v[lang];
    chrome.runtime.sendMessage(
      { action: MSG_ACTIONS.FILL_PROMPT, payload: { mode: 'text2img', prompt: r.prompt, negative: r.negative, params: '' } },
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
      <div className="flex items-center justify-center h-full">
        <div className="w-5 h-5 border-2 border-[#0061FF] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* 顶栏 */}
      <div className="flex items-center gap-2 p-3">
        <button
          onClick={() => navigate('/history')}
          className="text-xs text-[#0061FF] hover:underline"
        >
          返回历史
        </button>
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
                        <div key={aid} className="w-12 h-12 rounded overflow-hidden border border-[#0061FF]/20">
                          {assetUrls[aid] ? (
                            <img src={assetUrls[aid]} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full bg-blue-50 flex items-center justify-center text-[8px] text-[#0061FF]/50">IMG</div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()}
                <div className="px-3 py-2 bg-gradient-to-r from-[#0061FF] to-[#60EFFF] text-white text-sm rounded-lg rounded-br-none">
                  {msg.content_text}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {msg.content_json ? (
                  <>
                    {/* 结构化结果 */}
                    <section className="p-2 bg-gradient-to-br from-blue-50 to-cyan-50 rounded-lg">
                      <p className="text-[10px] text-[#0061FF] mb-0.5">
                        {msg.content_json[lang].shots && msg.content_json[lang].shots!.length > 0
                          ? (lang === 'zh' ? '总述' : 'Overview')
                          : 'Prompt'}
                      </p>
                      <p className="text-xs text-gray-800 whitespace-pre-wrap">{msg.content_json[lang].prompt}</p>
                    </section>
                    {/* 分镜卡片 */}
                    {msg.content_json[lang].shots && msg.content_json[lang].shots!.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[10px] text-[#64748b] font-medium px-0.5">
                          {lang === 'zh' ? `分镜 (${msg.content_json[lang].shots!.length})` : `Storyboard (${msg.content_json[lang].shots!.length})`}
                        </p>
                        {msg.content_json[lang].shots!.map((shot) => (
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
                    {msg.content_json[lang].negative && (
                      <section className="p-2 bg-gradient-to-br from-pink-50 to-rose-50 rounded-lg">
                        <p className="text-[10px] text-[#f5576c] mb-0.5">{lang === 'zh' ? '不希望出现' : 'Negative'}</p>
                        <p className="text-xs text-gray-800 whitespace-pre-wrap">{msg.content_json[lang].negative}</p>
                      </section>
                    )}
                    {msg.content_json[lang].params && (
                      <section className="p-2 bg-gradient-to-br from-emerald-50 to-teal-50 rounded-lg">
                        <p className="text-[10px] text-emerald-500 mb-0.5">{lang === 'zh' ? '参数建议' : 'Params'}</p>
                        <p className="text-xs text-gray-800 whitespace-pre-wrap">{msg.content_json[lang].params}</p>
                      </section>
                    )}
                    {/* 变体列表 */}
                    {msg.content_json[lang].variants && msg.content_json[lang].variants!.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-[10px] text-[#64748b] font-medium px-0.5">
                          {lang === 'zh' ? `变体 (${msg.content_json[lang].variants!.length})` : `Variants (${msg.content_json[lang].variants!.length})`}
                        </p>
                        {msg.content_json[lang].variants!.map((v, i) => (
                          <section key={i} className="p-2 bg-gradient-to-br from-purple-50 to-pink-50 rounded-lg border border-purple-100/60">
                            <p className="text-[10px] text-purple-600 font-medium mb-1">{v.label}</p>
                            <p className="text-xs text-gray-800 whitespace-pre-wrap">{v[lang].prompt}</p>
                            {v[lang].negative && (
                              <p className="text-[10px] text-[#f5576c] mt-1">
                                <span className="font-medium">{lang === 'zh' ? '不希望出现：' : 'Negative: '}</span>
                                {v[lang].negative}
                              </p>
                            )}
                            <div className="flex gap-1 mt-1.5">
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
                        ))}
                      </div>
                    )}
                    {/* 操作 */}
                    <div className="flex gap-1">
                      <button
                        onClick={() => handleFill(msg.content_json!)}
                        className="px-2 py-1 text-[10px] text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded hover:shadow-sm transition-all"
                      >
                        填入即梦
                      </button>
                      <button
                        onClick={() => handleCopy(msg.content_json!)}
                        className="px-2 py-1 text-[10px] text-[#0061FF] border border-[#0061FF]/20 rounded hover:bg-blue-50"
                      >
                        复制
                      </button>
                      <button
                        onClick={() => handleFavorite(msg.id)}
                        className="px-2 py-1 text-[10px] text-[#64748b] border border-gray-200 rounded hover:bg-gray-50"
                      >
                        收藏
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="px-3 py-2 bg-[#f0f4ff] text-sm text-[#64748b] rounded-lg rounded-bl-none">
                    {msg.content_text || '(无内容)'}
                  </div>
                )}
              </div>
            )}
          </div>
        ))}

        {/* 流式输出 */}
        {streamText && (
          <div className="p-2 bg-[#f0f4ff] rounded-lg">
            <p className="text-[10px] text-[#94a3b8] mb-0.5">生成中...</p>
            <pre className="text-xs text-[#64748b] whitespace-pre-wrap break-words font-sans">{streamText}</pre>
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
            className="flex-1 px-3 py-2 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0061FF]/30 focus:border-[#0061FF] disabled:opacity-40"
          />
          <button
            onClick={() => handleChat(chatInput)}
            disabled={chatLoading || !chatInput.trim()}
            className="px-4 py-2 text-sm text-white bg-gradient-to-r from-[#0061FF] to-[#60EFFF] rounded-lg hover:shadow-md transition-all disabled:opacity-50"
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
              className="px-2 py-0.5 text-[10px] text-[#64748b] bg-[#f0f4ff] rounded-full hover:bg-blue-50 disabled:opacity-40"
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
