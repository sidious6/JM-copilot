/**
 * 画布状态管理（Zustand）
 * 管理画布节点、连线、视口状态，支持增删改分镜
 * 支持多项目列表，自动保存到 chrome.storage.local
 */

import { create } from 'zustand';
import type { Edge, OnNodesChange, OnEdgesChange, OnConnect, Connection } from '@xyflow/react';
import { applyNodeChanges, applyEdgeChanges, addEdge } from '@xyflow/react';
import type {
  CanvasNode,
  CanvasProject,
  ShotNodeData,
  NoteNodeData,
  ReferenceNodeData,
  ComplianceNodeData,
  CanvasChatMessage,
  CanvasLogEntry,
} from '../types';
import { DEFAULT_SHOT_DATA, DEFAULT_VIEWPORT } from '../types';

// 当前活跃项目完整数据
const ACTIVE_PROJECT_KEY = 'canvas_project';
// 项目列表摘要（id + title + updatedAt）
const PROJECT_LIST_KEY = 'canvas_project_list';
const SAVE_DEBOUNCE_MS = 500;

let saveTimer: ReturnType<typeof setTimeout> | null = null;

interface ProjectListItem {
  id: string;
  title: string;
  updatedAt: string;
  shotCount: number;
}

interface CanvasState {
  projectId: string;
  title: string;
  globalStyle: string;
  nodes: CanvasNode[];
  edges: Edge[];
  viewport: { x: number; y: number; zoom: number };
  conversationId: string | null;
  chatMessages: CanvasChatMessage[];
  logEntries: CanvasLogEntry[];
  highlightedNodeIds: string[];

  // React Flow 回调
  onNodesChange: OnNodesChange<CanvasNode>;
  onEdgesChange: OnEdgesChange;
  onConnect: OnConnect;

  // 节点操作
  addShot: (position?: { x: number; y: number }) => string;
  updateShot: (nodeId: string, data: Partial<ShotNodeData>) => void;
  addNote: (position?: { x: number; y: number }) => string;
  updateNote: (nodeId: string, data: Partial<NoteNodeData>) => void;
  addReference: (data: ReferenceNodeData, position?: { x: number; y: number }) => string;
  addCompliance: (position?: { x: number; y: number }) => string;
  updateCompliance: (nodeId: string, data: Partial<ComplianceNodeData>) => void;
  deleteNode: (nodeId: string) => void;

  // 项目操作
  setTitle: (title: string) => void;
  setGlobalStyle: (style: string) => void;
  setViewport: (vp: { x: number; y: number; zoom: number }) => void;
  loadProject: (project: CanvasProject) => void;
  resetProject: () => void;

  // AI 对话
  setConversationId: (id: string | null) => void;
  setChatMessages: (msgs: CanvasChatMessage[]) => void;
  addChatMessage: (msg: CanvasChatMessage) => void;
  updateLastAssistantMessage: (content: string) => void;

  // 智能体日志
  addLogEntry: (entry: CanvasLogEntry) => void;
  updateLogEntry: (id: string, patch: Partial<CanvasLogEntry>) => void;
  setHighlightedNodeIds: (ids: string[]) => void;

  // 多项目管理
  listProjects: () => Promise<ProjectListItem[]>;
  switchProject: (projectId: string) => Promise<boolean>;
  deleteProject: (projectId: string) => Promise<void>;
  archiveCurrentAndReset: () => Promise<void>;

  // 持久化
  save: () => void;
  hydrate: () => Promise<void>;

  // 辅助
  getShotNodes: () => CanvasNode[];
  getOrderedShots: () => CanvasNode[];
  renumberShots: () => void;
}

function generateId(): string {
  return `node_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function debouncedSave(state: CanvasState) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => state.save(), SAVE_DEBOUNCE_MS);
}

function nextShotPosition(nodes: CanvasNode[]): { x: number; y: number } {
  const shotNodes = nodes.filter((n) => n.type === 'shot');
  const col = shotNodes.length % 4;
  const row = Math.floor(shotNodes.length / 4);
  return { x: 50 + col * 280, y: 50 + row * 320 };
}

function nextNotePosition(nodes: CanvasNode[]): { x: number; y: number } {
  const noteNodes = nodes.filter((n) => n.type === 'note');
  return { x: 50 + noteNodes.length * 220, y: 400 };
}

// 将当前项目序列化为 CanvasProject
function serializeProject(state: CanvasState): CanvasProject {
  return {
    id: state.projectId,
    title: state.title,
    globalStyle: state.globalStyle,
    nodes: state.nodes,
    edges: state.edges,
    viewport: state.viewport,
    updatedAt: new Date().toISOString(),
    conversationId: state.conversationId ?? undefined,
    chatMessages: state.chatMessages.length > 0 ? state.chatMessages : undefined,
    logEntries: state.logEntries.length > 0 ? state.logEntries : undefined,
  };
}

// 更新项目列表摘要
async function updateProjectListEntry(project: CanvasProject): Promise<void> {
  return new Promise<void>((resolve) => {
    chrome.storage.local.get(PROJECT_LIST_KEY, (data) => {
      const list: ProjectListItem[] = data[PROJECT_LIST_KEY] ?? [];
      const shotCount = project.nodes.filter((n) => n.type === 'shot').length;
      const entry: ProjectListItem = {
        id: project.id,
        title: project.title,
        updatedAt: project.updatedAt,
        shotCount,
      };
      const idx = list.findIndex((p) => p.id === project.id);
      if (idx >= 0) {
        list[idx] = entry;
      } else {
        list.unshift(entry);
      }
      chrome.storage.local.set({ [PROJECT_LIST_KEY]: list }, resolve);
    });
  });
}

// 从列表中移除项目摘要
async function removeProjectListEntry(projectId: string): Promise<void> {
  return new Promise<void>((resolve) => {
    chrome.storage.local.get(PROJECT_LIST_KEY, (data) => {
      const list: ProjectListItem[] = (data[PROJECT_LIST_KEY] ?? []).filter(
        (p: ProjectListItem) => p.id !== projectId,
      );
      chrome.storage.local.set({ [PROJECT_LIST_KEY]: list }, resolve);
    });
  });
}

// 保存项目完整数据到独立 key
function saveProjectData(project: CanvasProject): void {
  chrome.storage.local.set({ [`canvas_proj_${project.id}`]: project });
}

// 读取项目完整数据
async function loadProjectData(projectId: string): Promise<CanvasProject | null> {
  return new Promise((resolve) => {
    const key = `canvas_proj_${projectId}`;
    chrome.storage.local.get(key, (data) => {
      resolve((data[key] as CanvasProject) ?? null);
    });
  });
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
  projectId: `proj_${Date.now()}`,
  title: '未命名剧本',
  globalStyle: '',
  nodes: [],
  edges: [],
  viewport: DEFAULT_VIEWPORT,
  conversationId: null,
  chatMessages: [],
  logEntries: [],
  highlightedNodeIds: [],

  onNodesChange: (changes) => {
    set((s) => ({ nodes: applyNodeChanges(changes, s.nodes) as CanvasNode[] }));
    debouncedSave(get());
  },

  onEdgesChange: (changes) => {
    set((s) => ({ edges: applyEdgeChanges(changes, s.edges) }));
    debouncedSave(get());
  },

  onConnect: (connection: Connection) => {
    set((s) => ({ edges: addEdge(connection, s.edges) }));
    debouncedSave(get());
  },

  addShot: (position) => {
    const id = generateId();
    const { nodes } = get();
    const shotCount = nodes.filter((n) => n.type === 'shot').length;
    const newNode: CanvasNode = {
      id,
      type: 'shot',
      position: position ?? nextShotPosition(nodes),
      data: { ...DEFAULT_SHOT_DATA, shotNumber: shotCount + 1 },
    };
    set((s) => ({ nodes: [...s.nodes, newNode] }));
    debouncedSave(get());
    return id;
  },

  updateShot: (nodeId, data) => {
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === nodeId && n.type === 'shot'
          ? { ...n, data: { ...n.data, ...data } }
          : n,
      ) as CanvasNode[],
    }));
    debouncedSave(get());
  },

  addNote: (position) => {
    const id = generateId();
    const { nodes } = get();
    const newNode: CanvasNode = {
      id,
      type: 'note',
      position: position ?? nextNotePosition(nodes),
      data: { text: '' },
    };
    set((s) => ({ nodes: [...s.nodes, newNode] }));
    debouncedSave(get());
    return id;
  },

  updateNote: (nodeId, data) => {
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === nodeId && n.type === 'note'
          ? { ...n, data: { ...n.data, ...data } }
          : n,
      ) as CanvasNode[],
    }));
    debouncedSave(get());
  },

  addReference: (data, position) => {
    const id = generateId();
    const newNode: CanvasNode = {
      id,
      type: 'reference',
      position: position ?? { x: 50, y: 500 },
      data,
    };
    set((s) => ({ nodes: [...s.nodes, newNode] }));
    debouncedSave(get());
    return id;
  },

  addCompliance: (position) => {
    const id = generateId();
    const newNode: CanvasNode = {
      id,
      type: 'compliance',
      position: position ?? { x: 600, y: 50 },
      data: { status: 'idle', result: null, lastCheckedAt: null },
    };
    set((s) => ({ nodes: [...s.nodes, newNode] }));
    debouncedSave(get());
    return id;
  },

  updateCompliance: (nodeId, data) => {
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === nodeId && n.type === 'compliance'
          ? { ...n, data: { ...n.data, ...data } }
          : n,
      ) as CanvasNode[],
    }));
    debouncedSave(get());
  },

  deleteNode: (nodeId) => {
    set((s) => ({
      nodes: s.nodes.filter((n) => n.id !== nodeId),
      edges: s.edges.filter((e) => e.source !== nodeId && e.target !== nodeId),
    }));
    get().renumberShots();
    debouncedSave(get());
  },

  setTitle: (title) => {
    set({ title });
    debouncedSave(get());
  },

  setGlobalStyle: (globalStyle) => {
    set({ globalStyle });
    debouncedSave(get());
  },

  setViewport: (viewport) => {
    set({ viewport });
    debouncedSave(get());
  },

  loadProject: (project) => {
    set({
      projectId: project.id,
      title: project.title,
      globalStyle: project.globalStyle ?? '',
      nodes: project.nodes,
      edges: project.edges,
      viewport: project.viewport,
      conversationId: project.conversationId ?? null,
      chatMessages: project.chatMessages ?? [],
      logEntries: project.logEntries ?? [],
    });
  },

  resetProject: () => {
    set({
      projectId: `proj_${Date.now()}`,
      title: '未命名剧本',
      globalStyle: '',
      nodes: [],
      edges: [],
      viewport: DEFAULT_VIEWPORT,
      conversationId: null,
      chatMessages: [],
      logEntries: [],
      highlightedNodeIds: [],
    });
    get().save();
  },

  // AI 对话状态管理
  setConversationId: (id) => {
    set({ conversationId: id });
    debouncedSave(get());
  },

  setChatMessages: (msgs) => {
    set({ chatMessages: msgs });
    debouncedSave(get());
  },

  addChatMessage: (msg) => {
    set((s) => ({ chatMessages: [...s.chatMessages, msg] }));
    debouncedSave(get());
  },

  updateLastAssistantMessage: (content) => {
    set((s) => {
      const msgs = [...s.chatMessages];
      const last = msgs[msgs.length - 1];
      if (last?.role === 'assistant') {
        msgs[msgs.length - 1] = { ...last, content };
      } else {
        msgs.push({ id: `msg_${Date.now()}`, role: 'assistant', content });
      }
      return { chatMessages: msgs };
    });
    debouncedSave(get());
  },

  // 智能体日志
  addLogEntry: (entry) => {
    set((s) => ({ logEntries: [...s.logEntries, entry] }));
    debouncedSave(get());
  },

  updateLogEntry: (id, patch) => {
    set((s) => ({
      logEntries: s.logEntries.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
    debouncedSave(get());
  },

  setHighlightedNodeIds: (ids) => {
    set({ highlightedNodeIds: ids });
  },

  // 多项目管理
  listProjects: async () => {
    return new Promise<ProjectListItem[]>((resolve) => {
      chrome.storage.local.get(PROJECT_LIST_KEY, (data) => {
        const list: ProjectListItem[] = data[PROJECT_LIST_KEY] ?? [];
        resolve(list.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()));
      });
    });
  },

  switchProject: async (projectId) => {
    // 先保存当前项目
    const state = get();
    const currentProject = serializeProject(state);
    saveProjectData(currentProject);
    await updateProjectListEntry(currentProject);

    // 加载目标项目
    const target = await loadProjectData(projectId);
    if (!target) return false;

    set({
      projectId: target.id,
      title: target.title,
      globalStyle: target.globalStyle ?? '',
      nodes: target.nodes,
      edges: target.edges,
      viewport: target.viewport ?? DEFAULT_VIEWPORT,
      conversationId: target.conversationId ?? null,
      chatMessages: target.chatMessages ?? [],
      logEntries: target.logEntries ?? [],
      highlightedNodeIds: [],
    });

    // 更新活跃项目标记
    chrome.storage.local.set({ [ACTIVE_PROJECT_KEY]: target });
    return true;
  },

  deleteProject: async (projectId) => {
    chrome.storage.local.remove(`canvas_proj_${projectId}`);
    await removeProjectListEntry(projectId);
    // 如果删除的是当前项目，重置
    if (get().projectId === projectId) {
      get().resetProject();
    }
  },

  archiveCurrentAndReset: async () => {
    const state = get();
    // 只有非空项目才归档
    if (state.nodes.length > 0) {
      const project = serializeProject(state);
      saveProjectData(project);
      await updateProjectListEntry(project);
    }
    get().resetProject();
  },

  save: () => {
    const state = get();
    const project = serializeProject(state);
    // 保存到活跃项目 key（兼容旧逻辑）
    chrome.storage.local.set({ [ACTIVE_PROJECT_KEY]: project });
    // 同时保存到独立 key 并更新列表
    saveProjectData(project);
    void updateProjectListEntry(project);
  },

  hydrate: async () => {
    return new Promise<void>((resolve) => {
      chrome.storage.local.get(ACTIVE_PROJECT_KEY, (data) => {
        const project = data[ACTIVE_PROJECT_KEY] as CanvasProject | undefined;
        if (project && project.nodes) {
          set({
            projectId: project.id,
            title: project.title,
            globalStyle: project.globalStyle ?? '',
            nodes: project.nodes,
            edges: project.edges,
            viewport: project.viewport ?? DEFAULT_VIEWPORT,
            conversationId: project.conversationId ?? null,
            chatMessages: project.chatMessages ?? [],
            logEntries: project.logEntries ?? [],
          });
        }
        resolve();
      });
    });
  },

  getShotNodes: () => {
    return get().nodes.filter((n) => n.type === 'shot');
  },

  getOrderedShots: () => {
    const { nodes, edges } = get();
    const shotNodes = nodes.filter((n) => n.type === 'shot');
    if (shotNodes.length === 0) return [];

    const adjacency = new Map<string, string>();
    const hasIncoming = new Set<string>();
    for (const e of edges) {
      adjacency.set(e.source, e.target);
      hasIncoming.add(e.target);
    }

    const shotIds = new Set(shotNodes.map((n) => n.id));
    const starts = shotNodes.filter((n) => !hasIncoming.has(n.id));

    if (starts.length === 0) {
      return [...shotNodes].sort(
        (a, b) => (a.data as ShotNodeData).shotNumber - (b.data as ShotNodeData).shotNumber,
      );
    }

    const ordered: CanvasNode[] = [];
    const visited = new Set<string>();
    for (const start of starts) {
      let current: string | undefined = start.id;
      while (current && shotIds.has(current) && !visited.has(current)) {
        visited.add(current);
        const node = shotNodes.find((n) => n.id === current);
        if (node) ordered.push(node);
        current = adjacency.get(current);
      }
    }

    for (const n of shotNodes) {
      if (!visited.has(n.id)) ordered.push(n);
    }

    return ordered;
  },

  renumberShots: () => {
    const ordered = get().getOrderedShots();
    set((s) => ({
      nodes: s.nodes.map((n) => {
        if (n.type !== 'shot') return n;
        const idx = ordered.findIndex((o) => o.id === n.id);
        if (idx === -1) return n;
        return { ...n, data: { ...n.data, shotNumber: idx + 1 } };
      }) as CanvasNode[],
    }));
  },
}));
