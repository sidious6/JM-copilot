// 分镜自定义节点：画布上的核心节点，展示分镜信息并支持点击编辑各字段

import { memo, useState, useCallback } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import type { ShotNodeData } from '../types';
import { useCanvasStore } from '../store/canvas-store';
import { ShotPreviewImage } from '@/components/ShotPreviewImage';

function ShotNodeInner({ id, data, selected }: NodeProps & { data: ShotNodeData }) {
  const updateShot = useCanvasStore((s) => s.updateShot);
  const deleteNode = useCanvasStore((s) => s.deleteNode);
  const isHighlighted = useCanvasStore((s) => s.highlightedNodeIds.includes(id));
  const [editingField, setEditingField] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const startEdit = useCallback((field: string, value: string) => {
    setEditingField(field);
    setEditValue(value);
  }, []);

  const commitEdit = useCallback(() => {
    if (!editingField) return;
    updateShot(id, { [editingField]: editValue } as Partial<ShotNodeData>);
    setEditingField(null);
  }, [id, editingField, editValue, updateShot]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        commitEdit();
      }
      if (e.key === 'Escape') setEditingField(null);
    },
    [commitEdit],
  );

  const renderField = (field: string, label: string, value: string, multiline = false) => {
    if (editingField === field) {
      return multiline ? (
        <textarea
          autoFocus
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={handleKeyDown}
          className="w-full text-xs rounded-[var(--radius-sm)] px-1 py-0.5 resize-none focus:outline-none"
          style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-primary)', border: '1px solid var(--accent)' }}
          rows={3}
        />
      ) : (
        <input
          autoFocus
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={handleKeyDown}
          className="w-full text-xs rounded-[var(--radius-sm)] px-1 py-0.5 focus:outline-none"
          style={{ backgroundColor: 'var(--surface-overlay)', color: 'var(--text-primary)', border: '1px solid var(--accent)' }}
        />
      );
    }
    return (
      <div
        className="cursor-text rounded px-1 py-0.5 transition-colors"
        style={{ ['--hover-bg' as string]: 'var(--accent-subtle)' }}
        onClick={() => startEdit(field, value)}
      >
        <span className="text-[9px]" style={{ color: 'var(--text-tertiary)' }}>{label}</span>
        <p className="text-xs whitespace-pre-wrap min-h-[16px]" style={{ color: 'var(--text-primary)' }}>
          {value || <span style={{ color: 'var(--text-tertiary)', fontStyle: 'italic' }}>点击编辑</span>}
        </p>
      </div>
    );
  };

  return (
    <div
      className="w-[240px] rounded-[var(--radius-lg)] shadow-md border-2 transition-all"
      style={{
        backgroundColor: 'var(--surface-raised)',
        borderColor: isHighlighted || selected ? 'var(--accent)' : 'var(--border)',
        boxShadow: isHighlighted
          ? '0 0 12px oklch(0.68 0.16 30 / 0.25)'
          : selected
            ? '0 0 0 2px oklch(0.68 0.16 30 / 0.15)'
            : undefined,
        transform: isHighlighted ? 'scale(1.02)' : undefined,
      }}
    >
      <Handle type="target" position={Position.Left} className="!w-2.5 !h-2.5" style={{ backgroundColor: 'var(--theme-from)' }} />
      <Handle type="source" position={Position.Right} className="!w-2.5 !h-2.5" style={{ backgroundColor: 'var(--theme-from)' }} />

      {/* 头部 */}
      <div
        className="flex items-center justify-between px-2 py-1.5 rounded-t-[var(--radius-lg)]"
        style={{ backgroundColor: 'var(--violet-subtle)', borderBottom: '1px solid var(--border)' }}
      >
        <div className="flex items-center gap-1.5">
          <span
            className="inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold"
            style={{ backgroundColor: 'var(--violet)', color: 'var(--text-inverse)' }}
          >
            {data.shotNumber}
          </span>
          <span className="text-[10px] font-medium" style={{ color: 'var(--text-tertiary)' }}>
            分镜
          </span>
        </div>
        <button
          onClick={() => deleteNode(id)}
          className="w-5 h-5 flex items-center justify-center rounded text-xs"
          style={{ color: 'var(--text-tertiary)' }}
        >
          x
        </button>
      </div>

      {/* 关键帧预览 */}
      {(data.keyframeUrl || data.keyframeAssetId) && (
        <div className="px-2 pt-1.5">
          <ShotPreviewImage
            assetId={data.keyframeAssetId}
            urlFallback={data.keyframeUrl}
            className="w-full h-24 object-cover rounded-[var(--radius-sm)]"
          />
        </div>
      )}

      {/* 字段区 */}
      <div className="px-2 py-1.5 space-y-1">
        {renderField('description', '画面描述', data.description, true)}

        <div className="grid grid-cols-3 gap-1">
          {renderField('scale', '景别', data.scale)}
          {renderField('camera', '运镜', data.camera)}
          {renderField('duration', '时长', data.duration)}
        </div>

        {renderField('voiceover', '旁白', data.voiceover ?? '')}
        {renderField('sound', '音效', data.sound ?? '')}
      </div>

      {/* 操作按钮 */}
      <div className="flex gap-1 px-2 pb-1.5">
        <button
          onClick={(e) => {
            e.stopPropagation();
            const event = new CustomEvent('canvas:generate-keyframe', { detail: { nodeId: id, data } });
            window.dispatchEvent(event);
          }}
          className="flex-1 py-1 text-[9px] font-medium rounded-[var(--radius-sm)] transition-colors"
          style={{ color: 'var(--violet-text)', backgroundColor: 'var(--violet-subtle)' }}
        >
          生成画面
        </button>
        <button
          onClick={(e) => {
            e.stopPropagation();
            const event = new CustomEvent('canvas:fill-shot', { detail: { nodeId: id, data } });
            window.dispatchEvent(event);
          }}
          className="flex-1 py-1 text-[9px] font-medium rounded-[var(--radius-sm)] transition-colors"
          style={{ color: 'var(--accent-text)', backgroundColor: 'var(--accent-subtle)' }}
        >
          填入即梦
        </button>
      </div>
    </div>
  );
}

export const ShotNode = memo(ShotNodeInner);
