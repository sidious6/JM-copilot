/**
 * AI 助手：底部输入框 + 右侧智能体日志面板
 * 输入框悬浮在画布底部，日志面板在画布右侧展示操作记录
 * 点击日志条目可展开详情并高亮受影响的节点
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { fetchSSE, continueChat } from '@/lib/api';
import { getCopilotBackendUrlSync } from '@/lib/config';
import { useCanvasStore } from '../store/canvas-store';
import type { ShotNodeData, CanvasLogEntry } from '../types';
import type { ShotItem, SSEEvent } from '@aigc/shared';

// 带 node_id 的分镜项，用于区分修改和新增
interface ShotItemWithNodeId extends ShotItem {
  node_id?: string;
}

// 从分镜列表生成友好的摘要文本
function buildShotsSummary(shots: ShotItemWithNodeId[]): string {
  const updated = shots.filter((s) => s.node_id);
  const added = shots.filter((s) => !s.node_id);
  const lines: string[] = [];
  if (updated.length > 0) {
    lines.push(`修改了 ${updated.length} 个分镜:`);
    updated.forEach((s) => lines.push(`  [分镜${s.shot}] ${s.description?.slice(0, 40) || ''}${(s.description?.length ?? 0) > 40 ? '...' : ''}`));
  }
  if (added.length > 0) {
    lines.push(`新增了 ${added.length} 个分镜:`);
    added.forEach((s) => lines.push(`  [分镜${s.shot}] ${s.scale || ''} ${s.camera || ''} - ${s.description?.slice(0, 40) || ''}${(s.description?.length ?? 0) > 40 ? '...' : ''}`));
  }
  return lines.join('\n');
}

// 尝试从流式文本中解析出 shots 数组
function tryParseShotsFromText(text: string): ShotItemWithNodeId[] | null {
  try {
    const trimmed = text.trim();
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed?.shots)) return parsed.shots;
    if (Array.isArray(parsed)) return parsed;
  } catch { /* not valid JSON */ }
  return null;
}

// -- 右侧智能体日志列表（自适应高度，仅展示用户提问列表） --

export function AgentLogPanel() {
  const { logEntries, setHighlightedNodeIds } = useCanvasStore();
  const [listCollapsed, setListCollapsed] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // 新日志时自动滚动到底部
  useEffect(() => {
    if (!listCollapsed) {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
    }
  }, [logEntries.length, listCollapsed]);

  // 选中/取消选中日志条目
  const handleSelect = useCallback((entry: CanvasLogEntry) => {
    if (selectedId === entry.id) {
      setSelectedId(null);
      setHighlightedNodeIds([]);
    } else {
      setSelectedId(entry.id);
      setHighlightedNodeIds(entry.affectedNodeIds);
    }
  }, [selectedId, setHighlightedNodeIds]);

  const selectedEntry = logEntries.find((e) => e.id === selectedId) ?? null;

  if (logEntries.length === 0) return null;

  return (
    <>
      {/* 日志列表面板（自适应高度） */}
      <div className="backdrop-blur-xl rounded-[var(--radius-lg)] shadow-lg overflow-hidden" style={{ backgroundColor: 'color-mix(in oklch, var(--surface-raised) 85%, transparent)' }}>
        {/* 标题栏 */}
        <button
          onClick={() => setListCollapsed((v) => !v)}
          className="w-full flex items-center justify-between px-3 py-2 hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors"
        >
          <span className="text-[11px] font-medium" style={{ color: 'var(--text-primary)' }}>
            智能体日志
            <span className="ml-1.5 text-[9px] font-normal" style={{ color: 'var(--text-tertiary)' }}>
              ({logEntries.length})
            </span>
          </span>
          <svg
            width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
            className={`transition-transform ${listCollapsed ? '' : 'rotate-180'}`}
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {/* 日志条目列表 */}
        {!listCollapsed && (
          <div ref={listRef} className="overflow-y-auto px-2 pb-1.5 space-y-0.5 max-h-[280px]">
            {logEntries.map((entry) => {
              const isSelected = selectedId === entry.id;
              return (
                <div
                  key={entry.id}
                  className={`rounded-lg transition-all cursor-pointer ${
                    isSelected
                      ? ''
                      : ''
                  }`}
                  onClick={() => handleSelect(entry)}
                >
                  <div className="flex items-center gap-2 px-2.5 py-1.5">
                    <div className="shrink-0">
                      {entry.status === 'pending' && (
                        <span className="block w-2.5 h-2.5 rounded-full border-[1.5px] border-t-transparent animate-spin" style={{ borderColor: 'var(--theme-from)', borderTopColor: 'transparent' }} />
                      )}
                      {entry.status === 'done' && (
                        <span className="block w-2.5 h-2.5 rounded-full bg-emerald-400" />
                      )}
                      {entry.status === 'error' && (
                        <span className="block w-2.5 h-2.5 rounded-full bg-red-400" />
                      )}
                    </div>
                    <p className="flex-1 min-w-0 text-[11px] truncate leading-snug" style={{ color: 'var(--text-secondary)' }}>
                      {entry.userPrompt}
                    </p>
                    <span className="shrink-0 text-[9px]" style={{ color: 'var(--text-tertiary)' }}>
                      {new Date(entry.timestamp).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 详情浮层（独立模块，点击日志条目后出现） */}
      {selectedEntry && (
        <AgentLogDetail
          entry={selectedEntry}
          onClose={() => { setSelectedId(null); setHighlightedNodeIds([]); }}
        />
      )}
    </>
  );
}

// -- 日志详情独立模块（浮层卡片） --

function AgentLogDetail({ entry, onClose }: { entry: CanvasLogEntry; onClose: () => void }) {
  return (
    <div className="mt-2 backdrop-blur-xl rounded-[var(--radius-lg)] shadow-lg overflow-hidden" style={{ backgroundColor: 'color-mix(in oklch, var(--surface-raised) 85%, transparent)' }}>
      {/* 标题 */}
      <div className="flex items-center justify-between px-3 py-2">
        <p className="text-[10px] font-medium" style={{ color: 'var(--text-secondary)' }}>AI 执行详情</p>
        <button
          onClick={onClose}
          className="text-[9px] transition-colors"
          style={{ color: 'var(--text-tertiary)' }}
        >
          关闭
        </button>
      </div>
      {/* 内容 */}
      <div className="px-3 pb-3 overflow-y-auto max-h-[260px]">
        <div className="mb-2">
          <p className="text-[9px] mb-0.5" style={{ color: 'var(--text-tertiary)' }}>用户指令</p>
          <p className="text-[11px] leading-snug" style={{ color: 'var(--text-primary)' }}>{entry.userPrompt}</p>
        </div>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-[9px]" style={{ color: 'var(--text-tertiary)' }}>
            {new Date(entry.timestamp).toLocaleString('zh-CN')}
          </span>
          <span
            className="text-[9px] px-1.5 py-0.5 rounded-full"
            style={{
              backgroundColor: entry.status === 'done' ? 'var(--sage-subtle)' : entry.status === 'error' ? 'var(--rose-subtle)' : 'var(--accent-subtle)',
              color: entry.status === 'done' ? 'var(--sage)' : entry.status === 'error' ? 'var(--rose)' : 'var(--accent-text)',
            }}
          >
            {entry.status === 'done' ? '完成' : entry.status === 'error' ? '失败' : '执行中'}
          </span>
        </div>
        {entry.assistantContent && (
          <div className="mb-2">
            <p className="text-[9px] mb-0.5" style={{ color: 'var(--text-tertiary)' }}>执行结果</p>
            <div className="text-[11px] whitespace-pre-wrap leading-relaxed rounded-[var(--radius-sm)] p-2" style={{ color: 'var(--text-primary)', backgroundColor: 'var(--surface-overlay)' }}>
              {entry.assistantContent}
            </div>
          </div>
        )}
        {entry.affectedNodeIds.length > 0 && (
          <p className="text-[9px]" style={{ color: 'var(--accent-text)' }}>
            影响 {entry.affectedNodeIds.length} 个节点（已高亮）
          </p>
        )}
      </div>
    </div>
  );
}

// -- 底部悬浮输入框 --

export function AIInputBar() {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const {
    addShot, updateShot, getOrderedShots, onConnect,
    conversationId,
    setConversationId, addChatMessage, updateLastAssistantMessage,
    addLogEntry, updateLogEntry,
  } = useCanvasStore();

  // 构建当前画布状态摘要（附带 node_id 供 AI 引用修改）
  const buildCanvasContext = useCallback((): string => {
    const shots = getOrderedShots();
    if (shots.length === 0) return '当前画布为空，没有分镜。';
    const lines = shots.map((n) => {
      const d = n.data as ShotNodeData;
      return `[node_id=${n.id}] 分镜${d.shotNumber}: 景别=${d.scale || '未设置'}, 运镜=${d.camera || '未设置'}, 时长=${d.duration || '未设置'}, 描述=${d.description || '未设置'}${d.voiceover ? `, 旁白=${d.voiceover}` : ''}${d.sound ? `, 音效=${d.sound}` : ''}`;
    });
    return `当前画布有 ${shots.length} 个分镜:\n${lines.join('\n')}`;
  }, [getOrderedShots]);

  // 将分镜数据添加到画布并自动连线，返回新节点 ID 列表
  const addShotsToCanvas = useCallback(
    (shots: ShotItem[]): string[] => {
      const newIds: string[] = [];
      for (let i = 0; i < shots.length; i++) {
        const shot = shots[i];
        const id = addShot({
          x: 50 + (i % 4) * 280,
          y: 50 + Math.floor(i / 4) * 320,
        });
        updateShot(id, {
          shotNumber: shot.shot,
          scale: shot.scale,
          camera: shot.camera,
          description: shot.description,
          voiceover: shot.voiceover,
          sound: shot.sound,
          duration: shot.duration,
        });
        newIds.push(id);
      }
      for (let i = 0; i < newIds.length - 1; i++) {
        onConnect({
          source: newIds[i],
          target: newIds[i + 1],
          sourceHandle: null,
          targetHandle: null,
        });
      }
      return newIds;
    },
    [addShot, updateShot, onConnect],
  );

  // 处理 AI 返回的分镜：区分修改已有节点和新增节点
  const applyShotsToCanvas = useCallback(
    (shots: ShotItemWithNodeId[]): string[] => {
      const toUpdate = shots.filter((s) => s.node_id);
      const toAdd = shots.filter((s) => !s.node_id);
      const affectedIds: string[] = [];

      // 修改已有分镜（只更新 AI 返回的字段）
      for (const shot of toUpdate) {
        const patch: Partial<ShotNodeData> = {};
        if (shot.shot !== undefined) patch.shotNumber = shot.shot;
        if (shot.scale !== undefined) patch.scale = shot.scale;
        if (shot.camera !== undefined) patch.camera = shot.camera;
        if (shot.description !== undefined) patch.description = shot.description;
        if (shot.voiceover !== undefined) patch.voiceover = shot.voiceover;
        if (shot.sound !== undefined) patch.sound = shot.sound;
        if (shot.duration !== undefined) patch.duration = shot.duration;
        updateShot(shot.node_id!, patch);
        affectedIds.push(shot.node_id!);
      }

      // 新增分镜
      if (toAdd.length > 0) {
        const newIds = addShotsToCanvas(toAdd);
        affectedIds.push(...newIds);
      }

      return affectedIds;
    },
    [updateShot, addShotsToCanvas],
  );

  // 处理 AI 返回的 SSE 事件（新建和续聊共用）
  const handleSSEEvents = useCallback(
    (logId: string) => {
      let fullText = '';
      let shotsApplied = false;

      return {
        onEvent: (event: SSEEvent) => {
          if (event.type === 'message.delta') {
            fullText += event.delta;
            updateLastAssistantMessage('正在生成分镜...');
          }
          if (event.type === 'message.end') {
            const result = event.result as unknown as Record<string, unknown> | undefined;
            // 优先从 result.zh.shots 解析
            try {
              if (result?.zh && (result.zh as Record<string, unknown>).shots) {
                const shots = (result.zh as Record<string, unknown>).shots as ShotItemWithNodeId[];
                if (shots.length > 0) {
                  const hasUpdate = shots.some((s) => s.node_id);
                  const ids = hasUpdate ? applyShotsToCanvas(shots) : addShotsToCanvas(shots);
                  const summary = buildShotsSummary(shots);
                  updateLastAssistantMessage(summary);
                  updateLogEntry(logId, { status: 'done', assistantContent: summary, affectedNodeIds: ids });
                  shotsApplied = true;
                }
              }
            } catch { /* 解析失败继续尝试 */ }

            // 回退：从流式文本中解析 JSON
            if (!shotsApplied) {
              const parsedShots = tryParseShotsFromText(fullText);
              if (parsedShots && parsedShots.length > 0) {
                const hasUpdate = parsedShots.some((s) => s.node_id);
                const ids = hasUpdate ? applyShotsToCanvas(parsedShots) : addShotsToCanvas(parsedShots);
                const summary = buildShotsSummary(parsedShots);
                updateLastAssistantMessage(summary);
                updateLogEntry(logId, { status: 'done', assistantContent: summary, affectedNodeIds: ids });
                shotsApplied = true;
              }
            }

            // 都没有解析到 shots，显示原始文本
            if (!shotsApplied && fullText.trim()) {
              updateLastAssistantMessage(fullText);
              updateLogEntry(logId, { status: 'done', assistantContent: fullText });
            }
          }
          if (event.type === 'error') {
            addChatMessage({ id: `msg_${Date.now()}`, role: 'assistant', content: `错误: ${event.message}` });
            updateLogEntry(logId, { status: 'error', assistantContent: `错误: ${event.message}` });
          }
        },
        onError: (err: string) => {
          addChatMessage({ id: `msg_${Date.now()}`, role: 'assistant', content: `错误: ${err}` });
          updateLogEntry(logId, { status: 'error', assistantContent: `错误: ${err}` });
        },
      };
    },
    [addShotsToCanvas, applyShotsToCanvas, updateLastAssistantMessage, updateLogEntry, addChatMessage],
  );

  // 发送消息给 AI
  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || loading) return;

    // 创建日志条目
    const logId = `log_${Date.now()}`;
    const logEntry: CanvasLogEntry = {
      id: logId,
      timestamp: new Date().toISOString(),
      status: 'pending',
      userPrompt: text,
      assistantContent: '',
      affectedNodeIds: [],
    };
    addLogEntry(logEntry);

    // 同时保留 chatMessages 兼容
    const userMsg = { id: `msg_${Date.now()}`, role: 'user' as const, content: text };
    addChatMessage(userMsg);
    setInput('');
    setLoading(true);

    const canvasContext = buildCanvasContext();
    const { onEvent, onError } = handleSSEEvents(logId);

    try {
      if (conversationId) {
        // 已有对话：使用 continueChat 复用上下文
        continueChat(
          conversationId,
          text,
          undefined,
          onEvent,
          () => { setLoading(false); },
          (err) => { onError(err); setLoading(false); },
          canvasContext,
        );
      } else {
        // 首次对话：创建新 conversation
        const shotNodes = getOrderedShots();
        const body = {
          mode: 'canvas',
          prompt_brief: text,
          canvas_context: canvasContext,
          canvas_nodes: shotNodes.map((n) => ({ id: n.id, data: n.data })),
        };

        void fetchSSE(
          `${getCopilotBackendUrlSync()}/v1/generations`,
          body,
          onEvent,
          (headers) => {
            const cid = headers.get('X-Conversation-Id');
            if (cid) setConversationId(cid);
            setLoading(false);
          },
          (err) => { onError(err); setLoading(false); },
          { 'Idempotency-Key': crypto.randomUUID() },
        );
      }
    } catch (err) {
      const errMsg = `请求失败: ${err instanceof Error ? err.message : '未知错误'}`;
      addChatMessage({ id: `msg_${Date.now()}`, role: 'assistant', content: errMsg });
      updateLogEntry(logId, { status: 'error', assistantContent: errMsg });
      setLoading(false);
    }
  }, [input, loading, buildCanvasContext, getOrderedShots, conversationId, addChatMessage, updateLastAssistantMessage, setConversationId, addLogEntry, updateLogEntry, handleSSEEvents]);

  return (
    <div className="flex flex-col">
      {/* 快捷提示 */}
      {useCanvasStore.getState().logEntries.length === 0 && (
        <div className="flex items-center justify-center gap-2 mb-2">
          {[
            '生成一个 30 秒美食广告分镜',
            '帮我创建 5 个科幻电影分镜',
            '优化所有分镜的镜头语言',
          ].map((hint) => (
            <button
              key={hint}
              onClick={() => setInput(hint)}
              className="px-3 py-1.5 text-[10px] backdrop-blur-sm rounded-full shadow-sm transition-all whitespace-nowrap"
              style={{ color: 'var(--text-secondary)', backgroundColor: 'color-mix(in oklch, var(--surface-raised) 75%, transparent)' }}
            >
              {hint}
            </button>
          ))}
        </div>
      )}

      {/* 胶囊输入框 */}
      <div className="flex items-center gap-2 px-4 py-2.5 backdrop-blur-xl rounded-full shadow-lg" style={{ backgroundColor: 'color-mix(in oklch, var(--surface-raised) 85%, transparent)' }}>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          placeholder="描述你想要的分镜..."
          disabled={loading}
          className="flex-1 text-xs bg-transparent focus:outline-none"
          style={{ color: 'var(--text-primary)' }}
        />
        {loading ? (
          <span className="shrink-0 w-7 h-7 flex items-center justify-center">
            <span className="block w-4 h-4 rounded-full border-2 border-t-transparent animate-spin" style={{ borderColor: 'var(--theme-from)', borderTopColor: 'transparent' }} />
          </span>
        ) : (
          <button
            onClick={() => void handleSend()}
            disabled={!input.trim()}
            className="btn-gradient shrink-0 w-7 h-7 flex items-center justify-center rounded-full disabled:opacity-40"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
