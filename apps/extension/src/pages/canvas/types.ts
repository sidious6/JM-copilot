/**
 * 画布模式类型定义
 * 定义画布项目、节点数据、连线、AI 操作指令等核心类型
 */

import type { Node, Edge } from '@xyflow/react';

// -- 节点数据类型 --

export interface ShotNodeData {
  shotNumber: number;
  scale: string;
  camera: string;
  description: string;
  voiceover?: string;
  sound?: string;
  duration: string;
  keyframeUrl?: string;
  keyframeAssetId?: string;
  [key: string]: unknown;
}

export interface NoteNodeData {
  text: string;
  color?: string;
  [key: string]: unknown;
}

export interface ReferenceNodeData {
  assetId: string;
  imageUrl: string;
  description?: string;
  [key: string]: unknown;
}

export interface ComplianceNodeData {
  status: 'idle' | 'checking' | 'done' | 'error';
  result: import('@aigc/shared').CanvasComplianceResult | null;
  lastCheckedAt: string | null;
  [key: string]: unknown;
}

// -- React Flow 节点类型别名 --

export type ShotNode = Node<ShotNodeData, 'shot'>;
export type NoteNode = Node<NoteNodeData, 'note'>;
export type ReferenceNode = Node<ReferenceNodeData, 'reference'>;
export type ComplianceNode = Node<ComplianceNodeData, 'compliance'>;
export type CanvasNode = ShotNode | NoteNode | ReferenceNode | ComplianceNode;

// -- AI 对话消息 --

export interface CanvasChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

// -- 智能体日志条目 --

export interface CanvasLogEntry {
  id: string;
  timestamp: string;
  status: 'pending' | 'done' | 'error';
  userPrompt: string;
  assistantContent: string;
  affectedNodeIds: string[];
}

// -- 画布项目 --

export interface CanvasProject {
  id: string;
  title: string;
  globalStyle?: string;
  nodes: CanvasNode[];
  edges: Edge[];
  viewport: { x: number; y: number; zoom: number };
  updatedAt: string;
  conversationId?: string;
  chatMessages?: CanvasChatMessage[];
  logEntries?: CanvasLogEntry[];
}

// -- AI 操作指令 --

export type CanvasOperationType =
  | 'add_shot'
  | 'update_shot'
  | 'delete_shot'
  | 'reorder'
  | 'add_note'
  | 'delete_note'
  | 'update_style';

export interface CanvasOperation {
  type: CanvasOperationType;
  target?: string;
  data?: Partial<ShotNodeData> | NoteNodeData;
  position?: { x: number; y: number };
  order?: string[];
}

export interface CanvasAIResponse {
  message: string;
  operations: CanvasOperation[];
}

// -- 默认值 --

export const DEFAULT_SHOT_DATA: ShotNodeData = {
  shotNumber: 1,
  scale: '',
  camera: '',
  description: '',
  duration: '',
};

export const DEFAULT_VIEWPORT = { x: 0, y: 0, zoom: 1 };
