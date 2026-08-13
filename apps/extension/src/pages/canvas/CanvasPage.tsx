/**
 * 画布主页面
 * 集成 React Flow 画布、节点工具栏、顶部操作栏，提供分镜编排工作台
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  BackgroundVariant,
  ReactFlowProvider,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCanvasStore } from './store/canvas-store';
import { ShotNode } from './nodes/ShotNode';
import { NoteNode } from './nodes/NoteNode';
import { ReferenceNode } from './nodes/ReferenceNode';
import { ComplianceNodeComponent } from './nodes/ComplianceNode';
import { NodeToolbar } from './panels/NodeToolbar';
import { AgentLogPanel, AIInputBar } from './panels/AIAssistantPanel';
import { useToast } from '@/contexts/ToastContext';
import type { ShotNodeData } from './types';
import { formatStoryboardShotsBlock, buildKeyframeAtIndexByShot } from '@/lib/storyboard-text';
import { generateStoryboardImage, fetchConversation, fetchMessages, getAuthHeadersForImageFetch } from '@/lib/api';
import type { MessageItem } from '@/lib/api';
import { resolveJimengTabId, sendMessageToJimengTab } from '@/lib/jimeng-tab';
import {
  encodeImagePayloadForMessaging,
  fetchJimengReferenceBuffers,
} from '@/lib/jimeng-fill';
import type { JimengReferenceImageItem } from '@/lib/jimeng-fill';
import { getCopilotBackendUrlSync } from '@/lib/config';
import type { ShotItem } from '@aigc/shared';
import { MSG_ACTIONS } from '@aigc/shared';

const nodeTypes = {
  shot: ShotNode,
  note: NoteNode,
  reference: ReferenceNode,
  compliance: ComplianceNodeComponent,
};

interface ProjectListItem {
  id: string;
  title: string;
  updatedAt: string;
  shotCount: number;
}

function CanvasInner() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const {
    title,
    nodes,
    edges,
    viewport,
    onNodesChange,
    onEdgesChange,
    onConnect,
    setTitle,
    setViewport,
    hydrate,
    getOrderedShots,
    updateShot,
    archiveCurrentAndReset,
    listProjects,
    switchProject,
    deleteProject,
    projectId,
    setHighlightedNodeIds,
    setConversationId,
    addShot,
    addLogEntry,
  } = useCanvasStore();

  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(title);
  const [showProjectList, setShowProjectList] = useState(false);
  const [projectList, setProjectList] = useState<ProjectListItem[]>([]);
  const [showMiniMap, setShowMiniMap] = useState(false);
  const [batchGenerating, setBatchGenerating] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0 });

  // 初始化：从 storage 恢复画布数据，或从 URL 参数 conversationId 恢复
  useEffect(() => {
    const urlConversationId = searchParams.get('conversationId');
    if (urlConversationId) {
      void restoreFromConversation(urlConversationId);
    } else {
      void hydrate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 从消息列表中提取分镜数据并添加到画布
  const restoreShotsFromMessages = useCallback((messages: MessageItem[]) => {
    const assistantMsgs = messages.filter((m) => m.role === 'assistant');
    const userMsgs = messages.filter((m) => m.role === 'user');

    // 从最后一条 assistant 消息中提取分镜
    for (let i = assistantMsgs.length - 1; i >= 0; i--) {
      const msg = assistantMsgs[i];
      const json = msg.content_json as Record<string, unknown> | null;
      const zhData = json?.zh as Record<string, unknown> | undefined;
      const shots = zhData?.shots as Array<Record<string, unknown>> | undefined;

      if (shots && shots.length > 0) {
        const newIds: string[] = [];
        for (let j = 0; j < shots.length; j++) {
          const shot = shots[j];
          const id = addShot({
            x: 50 + (j % 4) * 280,
            y: 50 + Math.floor(j / 4) * 320,
          });
          updateShot(id, {
            shotNumber: (shot.shot as number) || j + 1,
            scale: (shot.scale as string) || '',
            camera: (shot.camera as string) || '',
            description: (shot.description as string) || '',
            voiceover: (shot.voiceover as string) || undefined,
            sound: (shot.sound as string) || undefined,
            duration: (shot.duration as string) || '',
          });
          newIds.push(id);
        }
        // 自动连线
        for (let j = 0; j < newIds.length - 1; j++) {
          onConnect({ source: newIds[j], target: newIds[j + 1], sourceHandle: null, targetHandle: null });
        }
        break; // 只取最后一组有效分镜
      }
    }

    // 恢复日志条目
    for (let i = 0; i < userMsgs.length; i++) {
      const userMsg = userMsgs[i];
      const assistantMsg = assistantMsgs[i];
      addLogEntry({
        id: `log_restored_${i}`,
        timestamp: userMsg.created_at,
        status: assistantMsg ? 'done' : 'error',
        userPrompt: userMsg.content_text,
        assistantContent: assistantMsg?.content_text || '',
        affectedNodeIds: [],
      });
    }
  }, [addShot, updateShot, onConnect, addLogEntry]);

  // 从后端 conversationId 恢复画布状态
  const restoreFromConversation = useCallback(async (convId: string) => {
    try {
      const [conv, msgRes] = await Promise.all([
        fetchConversation(convId),
        fetchMessages(convId),
      ]);

      // 先归档当前项目再恢复
      await archiveCurrentAndReset();

      // 设置 conversationId 和标题
      setConversationId(convId);
      const convTitle = (conv as Record<string, unknown>).title as string | undefined;
      if (convTitle) setTitle(convTitle);

      // 从消息中恢复分镜和日志
      const messages = msgRes.messages;
      restoreShotsFromMessages(messages);

      toast('已从历史记录恢复画布', 'success');
    } catch (err) {
      toast(`恢复失败: ${err instanceof Error ? err.message : '未知错误'}`, 'error');
      void hydrate();
    }
  }, [archiveCurrentAndReset, setConversationId, setTitle, restoreShotsFromMessages, hydrate, toast]);

  // 监听分镜节点的自定义事件
  useEffect(() => {
    const handleGenerateKeyframe = async (e: Event) => {
      const { nodeId, data } = (e as CustomEvent).detail as { nodeId: string; data: ShotNodeData };
      if (!data.description) {
        toast('请先填写画面描述', 'error');
        return;
      }
      toast('正在生成关键帧...', 'info');
      try {
        const shot: ShotItem = {
          shot: data.shotNumber,
          scale: data.scale,
          camera: data.camera,
          description: data.description,
          voiceover: data.voiceover,
          sound: data.sound,
          duration: data.duration,
        };
        const res = await generateStoryboardImage({ shot, lang: 'zh' });
        updateShot(nodeId, { keyframeUrl: res.image_url, keyframeAssetId: res.asset_id });
        toast('关键帧生成成功', 'success');
      } catch (err) {
        toast(`生成失败: ${err instanceof Error ? err.message : '未知错误'}`, 'error');
      }
    };

    const handleFillShot = async (e: Event) => {
      const { data } = (e as CustomEvent).detail as { nodeId: string; data: ShotNodeData };
      if (!data.description) {
        toast('请先填写画面描述', 'error');
        return;
      }
      const shot: ShotItem = {
        shot: data.shotNumber,
        scale: data.scale,
        camera: data.camera,
        description: data.description,
        voiceover: data.voiceover,
        sound: data.sound,
        duration: data.duration,
      };

      // 收集关键帧图片
      const refItems: JimengReferenceImageItem[] = [];
      const shotOrder: number[] = [];
      if (data.keyframeAssetId || data.keyframeUrl) {
        refItems.push({ assetId: data.keyframeAssetId, fallbackUrl: data.keyframeUrl || '' });
        shotOrder.push(data.shotNumber);
      }
      const atIndexByShot = buildKeyframeAtIndexByShot(0, shotOrder);
      const text = formatStoryboardShotsBlock([shot], true, Object.keys(atIndexByShot).length > 0 ? atIndexByShot : undefined);

      try {
        const tabId = await resolveJimengTabId();
        if (!tabId) {
          await navigator.clipboard.writeText(text);
          toast('未找到即梦页面，已复制到剪贴板', 'error');
          return;
        }

        const doFillPrompt = () => {
          sendMessageToJimengTab(tabId, {
            action: MSG_ACTIONS.FILL_PROMPT,
            payload: { prompt: text, negative: '', params: '' },
          });
          toast('已填入即梦', 'success');
        };

        // 有图片时先注入再填入文字
        if (refItems.length > 0) {
          try {
            const apiBase = getCopilotBackendUrlSync();
            const headers = await getAuthHeadersForImageFetch();
            const buffers = await fetchJimengReferenceBuffers(refItems, apiBase, headers);
            const inj = (await sendMessageToJimengTab(tabId, {
              action: MSG_ACTIONS.INJECT_REFERENCE_BLOBS,
              payload: { encoding: 'base64' as const, items: encodeImagePayloadForMessaging(buffers) },
            })) as { success?: boolean; error?: string };
            if (!inj?.success && inj?.error) {
              toast(`参考图注入失败：${inj.error}（将仅填入文字）`, 'info');
            }
            setTimeout(doFillPrompt, inj?.success ? 400 : 0);
          } catch (imgErr) {
            toast(`参考图拉取失败：${imgErr instanceof Error ? imgErr.message : String(imgErr)}（将仅填入文字）`, 'info');
            doFillPrompt();
          }
        } else {
          doFillPrompt();
        }
      } catch {
        await navigator.clipboard.writeText(text);
        toast('填入失败，已复制到剪贴板', 'error');
      }
    };

    window.addEventListener('canvas:generate-keyframe', handleGenerateKeyframe);
    window.addEventListener('canvas:fill-shot', handleFillShot);
    return () => {
      window.removeEventListener('canvas:generate-keyframe', handleGenerateKeyframe);
      window.removeEventListener('canvas:fill-shot', handleFillShot);
    };
  }, [toast, updateShot]);

  // 退出画布
  const handleExit = useCallback(() => {
    navigate('/generate');
  }, [navigate]);

  // 标题编辑
  const commitTitle = useCallback(() => {
    setTitle(titleDraft.trim() || '未命名剧本');
    setEditingTitle(false);
  }, [titleDraft, setTitle]);

  // 将分镜节点数据转为 ShotItem
  const toShotItems = useCallback((): ShotItem[] => {
    const ordered = getOrderedShots();
    return ordered.map((n, i) => {
      const d = n.data as ShotNodeData;
      return {
        shot: i + 1,
        scale: d.scale,
        camera: d.camera,
        description: d.description,
        voiceover: d.voiceover,
        sound: d.sound,
        duration: d.duration,
      };
    });
  }, [getOrderedShots]);

  // 复制全部
  const handleCopyAll = useCallback(async () => {
    const shots = toShotItems();
    if (shots.length === 0) {
      toast('没有分镜可复制', 'error');
      return;
    }
    const text = formatStoryboardShotsBlock(shots, true);
    await navigator.clipboard.writeText(text);
    toast('已复制全部分镜', 'success');
  }, [toShotItems, toast]);

  // 全部填入即梦
  const handleFillAll = useCallback(async () => {
    const ordered = getOrderedShots();
    if (ordered.length === 0) {
      toast('没有分镜可填入', 'error');
      return;
    }

    // 构建 ShotItem 列表并收集关键帧图片
    const shots: ShotItem[] = [];
    const refItems: JimengReferenceImageItem[] = [];
    const shotOrder: number[] = [];
    ordered.forEach((n, i) => {
      const d = n.data as ShotNodeData;
      const shotNum = i + 1;
      shots.push({
        shot: shotNum,
        scale: d.scale,
        camera: d.camera,
        description: d.description,
        voiceover: d.voiceover,
        sound: d.sound,
        duration: d.duration,
      });
      if (d.keyframeAssetId || d.keyframeUrl) {
        refItems.push({ assetId: d.keyframeAssetId, fallbackUrl: d.keyframeUrl || '' });
        shotOrder.push(shotNum);
      }
    });

    const atIndexByShot = buildKeyframeAtIndexByShot(0, shotOrder);
    const text = formatStoryboardShotsBlock(shots, true, Object.keys(atIndexByShot).length > 0 ? atIndexByShot : undefined);

    try {
      const tabId = await resolveJimengTabId();
      if (!tabId) {
        await navigator.clipboard.writeText(text);
        toast('未找到即梦页面，已复制到剪贴板', 'error');
        return;
      }

      const doFillPrompt = () => {
        sendMessageToJimengTab(tabId, {
          action: MSG_ACTIONS.FILL_PROMPT,
          payload: { prompt: text, negative: '', params: '' },
        });
        toast('已填入即梦', 'success');
      };

      // 有图片时先注入再填入文字
      if (refItems.length > 0) {
        try {
          const apiBase = getCopilotBackendUrlSync();
          const headers = await getAuthHeadersForImageFetch();
          const buffers = await fetchJimengReferenceBuffers(refItems, apiBase, headers);
          const inj = (await sendMessageToJimengTab(tabId, {
            action: MSG_ACTIONS.INJECT_REFERENCE_BLOBS,
            payload: { encoding: 'base64' as const, items: encodeImagePayloadForMessaging(buffers) },
          })) as { success?: boolean; error?: string };
          if (!inj?.success && inj?.error) {
            toast(`参考图注入失败：${inj.error}（将仅填入文字）`, 'info');
          }
          setTimeout(doFillPrompt, inj?.success ? 400 : 0);
        } catch (imgErr) {
          toast(`参考图拉取失败：${imgErr instanceof Error ? imgErr.message : String(imgErr)}（将仅填入文字）`, 'info');
          doFillPrompt();
        }
      } else {
        doFillPrompt();
      }
    } catch {
      await navigator.clipboard.writeText(text);
      toast('填入失败，已复制到剪贴板', 'error');
    }
  }, [getOrderedShots, toast]);

  // 新建项目（先归档当前项目）
  const handleNewProject = useCallback(async () => {
    await archiveCurrentAndReset();
    toast('已新建剧本', 'success');
  }, [archiveCurrentAndReset, toast]);

  // 加载项目列表
  const handleShowProjectList = useCallback(async () => {
    const list = await listProjects();
    setProjectList(list);
    setShowProjectList((v) => !v);
  }, [listProjects]);

  // 切换项目
  const handleSwitchProject = useCallback(async (id: string) => {
    if (id === projectId) {
      setShowProjectList(false);
      return;
    }
    const ok = await switchProject(id);
    if (ok) {
      toast('已切换项目', 'success');
    } else {
      toast('项目不存在', 'error');
    }
    setShowProjectList(false);
  }, [projectId, switchProject, toast]);

  // 删除项目
  const handleDeleteProject = useCallback(async (id: string) => {
    await deleteProject(id);
    setProjectList((prev) => prev.filter((p) => p.id !== id));
    toast('已删除', 'success');
  }, [deleteProject, toast]);

  // 批量生成关键帧
  const handleBatchGenerate = useCallback(async () => {
    const ordered = getOrderedShots();
    const eligible = ordered.filter((n) => {
      const d = n.data as ShotNodeData;
      return d.description && !d.keyframeUrl;
    });
    if (eligible.length === 0) {
      toast('没有可生成的分镜（已有关键帧或无描述）', 'info');
      return;
    }
    setBatchGenerating(true);
    setBatchProgress({ current: 0, total: eligible.length });
    let success = 0;
    let fail = 0;
    for (let i = 0; i < eligible.length; i++) {
      setBatchProgress({ current: i + 1, total: eligible.length });
      const node = eligible[i];
      const d = node.data as ShotNodeData;
      try {
        const shot: ShotItem = {
          shot: d.shotNumber, scale: d.scale, camera: d.camera,
          description: d.description, voiceover: d.voiceover,
          sound: d.sound, duration: d.duration,
        };
        const res = await generateStoryboardImage({ shot, lang: 'zh' });
        updateShot(node.id, { keyframeUrl: res.image_url, keyframeAssetId: res.asset_id });
        success++;
      } catch {
        fail++;
      }
    }
    setBatchGenerating(false);
    const msg = `批量生成完成：成功 ${success}，失败 ${fail}`;
    toast(msg, fail > 0 ? 'info' : 'success');
  }, [getOrderedShots, updateShot, toast]);

  // 节点数量统计
  const shotCount = useMemo(() => nodes.filter((n) => n.type === 'shot').length, [nodes]);

  return (
    <div className="relative h-full w-full overflow-hidden" style={{ backgroundColor: 'var(--surface-base)' }}>
      {/* 全屏画布 */}
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        nodeTypes={nodeTypes}
        defaultViewport={viewport}
        onMoveEnd={(_, vp) => setViewport(vp)}
        fitView={nodes.length > 0}
        deleteKeyCode="Delete"
        onPaneClick={() => setHighlightedNodeIds([])}
        className="!absolute inset-0"
        style={{ backgroundColor: 'var(--surface-base)' } as React.CSSProperties}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="var(--border-strong)" />
        <Controls
          showInteractive={false}
          className="!border-0 !rounded-[var(--radius-lg)] !shadow-lg backdrop-blur-sm"
          style={{ backgroundColor: 'color-mix(in oklch, var(--surface-raised) 85%, transparent)' } as React.CSSProperties}
        />
        {showMiniMap && (
          <MiniMap
            nodeColor={(n) => {
              if (n.type === 'shot') return '#818cf8';
              if (n.type === 'note') return '#fbbf24';
              return '#34d399';
            }}
            className="!border-0 !rounded-[var(--radius-lg)] !shadow-lg backdrop-blur-sm"
            style={{ backgroundColor: 'color-mix(in oklch, var(--surface-raised) 75%, transparent)' } as React.CSSProperties}
          />
        )}
      </ReactFlow>

      {/* 右下角缩略图切换按钮 */}
      <button
        onClick={() => setShowMiniMap((v) => !v)}
        className="absolute bottom-3 right-3 z-10 px-2 py-1 text-[10px] backdrop-blur-sm rounded-[var(--radius-md)] shadow-lg transition-colors"
        style={{ color: 'var(--text-secondary)', backgroundColor: 'color-mix(in oklch, var(--surface-raised) 85%, transparent)' }}
      >
        {showMiniMap ? '收起地图' : '展开地图'}
      </button>

      {/* 悬浮顶部操作栏 */}
      <div
        className="absolute top-3 left-3 right-3 z-10 flex items-center gap-2 px-4 py-2 backdrop-blur-xl rounded-[var(--radius-lg)] shadow-lg"
        style={{ backgroundColor: 'color-mix(in oklch, var(--surface-raised) 85%, transparent)' }}
      >
        <button
          onClick={handleExit}
          className="px-2.5 py-1 text-[11px] rounded-[var(--radius-md)] transition-colors"
          style={{ color: 'var(--text-secondary)' }}
        >
          &larr; 退出
        </button>

        {editingTitle ? (
          <input
            autoFocus
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitTitle();
              if (e.key === 'Escape') setEditingTitle(false);
            }}
            className="flex-1 text-sm font-medium bg-transparent focus:outline-none"
            style={{ color: 'var(--text-primary)', borderBottom: '1px solid var(--accent)' }}
          />
        ) : (
          <button
            onClick={() => {
              setTitleDraft(title);
              setEditingTitle(true);
            }}
            className="flex-1 text-left text-sm font-medium transition-colors truncate"
            style={{ color: 'var(--text-primary)' }}
          >
            {title}
          </button>
        )}

        <span className="text-[10px] shrink-0" style={{ color: 'var(--text-tertiary)' }}>
          {shotCount} 个分镜
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={handleCopyAll}
            className="px-2.5 py-1 text-[10px] font-medium rounded-[var(--radius-md)] transition-colors"
            style={{ color: 'var(--accent-text)' }}
          >
            复制全部
          </button>
          <button
            onClick={handleFillAll}
            className="btn-gradient px-2.5 py-1 text-[10px] rounded-[var(--radius-md)]"
          >
            全部填入
          </button>
          <button
            onClick={() => void handleBatchGenerate()}
            disabled={batchGenerating}
            className="px-2.5 py-1 text-[10px] font-medium rounded-[var(--radius-md)] transition-colors disabled:opacity-50"
            style={{ color: 'var(--violet-text)', backgroundColor: 'var(--violet-subtle)' }}
          >
            {batchGenerating ? `生成中 ${batchProgress.current}/${batchProgress.total}` : '批量生成'}
          </button>
          <button
            onClick={() => void handleShowProjectList()}
            className="px-2.5 py-1 text-[10px] rounded-[var(--radius-md)] transition-colors"
            style={{ color: 'var(--text-secondary)' }}
          >
            项目
          </button>
          <button
            onClick={() => void handleNewProject()}
            className="px-2.5 py-1 text-[10px] rounded-[var(--radius-md)] transition-colors"
            style={{ color: 'var(--text-secondary)' }}
          >
            新建
          </button>
        </div>
      </div>

      {/* 项目列表下拉 */}
      {showProjectList && (
        <div
          className="absolute top-14 right-3 z-20 w-64 max-h-[300px] overflow-y-auto backdrop-blur-xl rounded-[var(--radius-lg)] shadow-xl p-2 space-y-1"
          style={{ backgroundColor: 'color-mix(in oklch, var(--surface-raised) 92%, transparent)' }}
        >
          <p className="text-[10px] px-2 py-1" style={{ color: 'var(--text-tertiary)' }}>历史项目</p>
          {projectList.length === 0 && (
            <p className="text-[11px] px-2 py-2 text-center" style={{ color: 'var(--text-tertiary)' }}>暂无历史项目</p>
          )}
          {projectList.map((p) => (
            <div
              key={p.id}
              className={`flex items-center gap-2 px-2 py-1.5 rounded-[var(--radius-md)] cursor-pointer transition-colors`}
              style={{
                backgroundColor: p.id === projectId ? 'var(--accent-subtle)' : undefined,
              }}
              onClick={() => void handleSwitchProject(p.id)}
            >
              <div className="flex-1 min-w-0">
                <p className="text-[11px] truncate" style={{ color: 'var(--text-primary)' }}>
                  {p.title}
                  {p.id === projectId && <span className="ml-1" style={{ color: 'var(--accent-text)' }}>(当前)</span>}
                </p>
                <p className="text-[9px]" style={{ color: 'var(--text-tertiary)' }}>
                  {p.shotCount} 个分镜 · {new Date(p.updatedAt).toLocaleDateString()}
                </p>
              </div>
              {p.id !== projectId && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleDeleteProject(p.id);
                  }}
                  className="shrink-0 text-[10px] text-red-400 hover:text-red-600 px-1"
                >
                  删除
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 悬浮左侧工具栏 */}
      <div className="absolute left-3 top-1/2 -translate-y-1/2 z-10">
        <NodeToolbar />
      </div>

      {/* 右侧智能体日志面板（自适应高度） */}
      <div className="absolute top-16 right-3 z-10 w-[220px]">
        <AgentLogPanel />
      </div>

      {/* 悬浮底部 AI 输入框 */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10 w-[60%] max-w-[500px]">
        <AIInputBar />
      </div>
    </div>
  );
}

export function CanvasPage() {
  return (
    <ReactFlowProvider>
      <CanvasInner />
    </ReactFlowProvider>
  );
}
