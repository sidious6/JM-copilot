// 备注自定义节点：画布上的自由文本卡片

import { memo, useState, useCallback } from 'react';
import type { NodeProps } from '@xyflow/react';
import type { NoteNodeData } from '../types';
import { useCanvasStore } from '../store/canvas-store';

const NOTE_COLORS: Record<string, { bg: string; border: string }> = {
  yellow: { bg: 'var(--amber-subtle)', border: 'var(--amber)' },
  blue: { bg: 'var(--accent-subtle)', border: 'var(--accent)' },
  green: { bg: 'var(--sage-subtle)', border: 'var(--sage)' },
  pink: { bg: 'var(--rose-subtle)', border: 'var(--rose)' },
};

function NoteNodeInner({ id, data, selected }: NodeProps & { data: NoteNodeData }) {
  const updateNote = useCanvasStore((s) => s.updateNote);
  const deleteNode = useCanvasStore((s) => s.deleteNode);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(data.text);

  const commit = useCallback(() => {
    updateNote(id, { text });
    setEditing(false);
  }, [id, text, updateNote]);

  const colors = NOTE_COLORS[data.color ?? 'yellow'] ?? NOTE_COLORS.yellow;

  return (
    <div
      className="w-[180px] min-h-[80px] rounded-[var(--radius-md)] border-2 shadow-sm transition-colors"
      style={{
        backgroundColor: colors.bg,
        borderColor: colors.border,
        boxShadow: selected ? '0 0 0 2px oklch(0.68 0.16 30 / 0.15)' : undefined,
      }}
    >
      <div className="flex items-center justify-between px-2 py-1" style={{ borderBottom: `1px solid ${colors.border}` }}>
        <span className="text-[10px] font-medium" style={{ color: 'var(--text-tertiary)' }}>备注</span>
        <button
          onClick={() => deleteNode(id)}
          className="w-4 h-4 flex items-center justify-center rounded text-[10px]"
          style={{ color: 'var(--text-tertiary)' }}
        >
          x
        </button>
      </div>

      <div className="px-2 py-1.5">
        {editing ? (
          <textarea
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setText(data.text);
                setEditing(false);
              }
            }}
            className="w-full text-xs bg-transparent border-none resize-none focus:outline-none min-h-[48px]"
            style={{ color: 'var(--text-primary)' }}
            rows={3}
          />
        ) : (
          <div
            className="cursor-text min-h-[48px] text-xs whitespace-pre-wrap"
            style={{ color: 'var(--text-primary)' }}
            onClick={() => setEditing(true)}
          >
            {data.text || (
              <span style={{ color: 'var(--text-tertiary)', fontStyle: 'italic' }}>点击编辑</span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export const NoteNode = memo(NoteNodeInner);
