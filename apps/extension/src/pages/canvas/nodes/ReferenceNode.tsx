// 参考图自定义节点：画布上的参考图片卡片

import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import type { NodeProps } from '@xyflow/react';
import type { ReferenceNodeData } from '../types';
import { useCanvasStore } from '../store/canvas-store';

function ReferenceNodeInner({ id, data, selected }: NodeProps & { data: ReferenceNodeData }) {
  const deleteNode = useCanvasStore((s) => s.deleteNode);

  return (
    <div
      className="w-[160px] rounded-[var(--radius-md)] shadow-sm border-2 transition-colors"
      style={{
        backgroundColor: 'var(--surface-raised)',
        borderColor: selected ? 'var(--accent)' : 'var(--border)',
        boxShadow: selected ? '0 0 0 2px oklch(0.68 0.16 30 / 0.15)' : undefined,
      }}
    >
      <Handle type="source" position={Position.Right} className="!w-2 !h-2" style={{ backgroundColor: 'var(--theme-from)' }} />

      <div className="flex items-center justify-between px-2 py-1" style={{ borderBottom: '1px solid var(--border)' }}>
        <span className="text-[10px] font-medium" style={{ color: 'var(--text-tertiary)' }}>参考图</span>
        <button
          onClick={() => deleteNode(id)}
          className="w-4 h-4 flex items-center justify-center rounded text-[10px]"
          style={{ color: 'var(--text-tertiary)' }}
        >
          x
        </button>
      </div>

      <div className="p-1.5">
        <img
          src={data.imageUrl}
          alt={data.description ?? '参考图'}
          className="w-full h-24 object-cover rounded-[var(--radius-sm)]"
        />
        {data.description && (
          <p className="text-[10px] mt-1 px-0.5 line-clamp-2" style={{ color: 'var(--text-tertiary)' }}>
            {data.description}
          </p>
        )}
      </div>
    </div>
  );
}

export const ReferenceNode = memo(ReferenceNodeInner);
