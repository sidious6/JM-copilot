/**
 * 节点创建工具栏：画布左侧垂直工具栏
 */

import { useCallback, useRef } from 'react';
import { useCanvasStore } from '../store/canvas-store';
import { uploadAsset } from '@/lib/api';
import type { ReferenceNodeData } from '../types';

export function NodeToolbar() {
  const addShot = useCanvasStore((s) => s.addShot);
  const addNote = useCanvasStore((s) => s.addNote);
  const addReference = useCanvasStore((s) => s.addReference);
  const addCompliance = useCanvasStore((s) => s.addCompliance);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAddShot = useCallback(() => {
    addShot();
  }, [addShot]);

  const handleAddNote = useCallback(() => {
    addNote();
  }, [addNote]);

  const handleUploadRef = useCallback(async (files: FileList) => {
    for (const file of Array.from(files)) {
      try {
        const asset = await uploadAsset(file);
        const data: ReferenceNodeData = {
          assetId: asset.id,
          imageUrl: asset.url ?? URL.createObjectURL(file),
          description: file.name,
        };
        addReference(data);
      } catch {
        const data: ReferenceNodeData = {
          assetId: `local_${Date.now()}`,
          imageUrl: URL.createObjectURL(file),
          description: file.name,
        };
        addReference(data);
      }
    }
  }, [addReference]);

  return (
    <div
      className="flex flex-col gap-1.5 px-1.5 py-3 rounded-[var(--radius-lg)] shadow-lg backdrop-blur-xl z-10"
      style={{ backgroundColor: 'color-mix(in oklch, var(--surface-raised) 85%, transparent)' }}
    >
      <button
        onClick={handleAddShot}
        className="flex items-center justify-center w-9 h-9 text-[10px] font-medium rounded-[var(--radius-md)] transition-colors"
        style={{ color: 'var(--accent-text)', backgroundColor: 'var(--accent-subtle)' }}
        title="添加分镜"
      >
        <span className="flex flex-col items-center leading-tight">
          <span className="text-sm">+</span>
          <span className="text-[8px] -mt-0.5">分镜</span>
        </span>
      </button>
      <button
        onClick={handleAddNote}
        className="flex items-center justify-center w-9 h-9 text-[10px] font-medium rounded-[var(--radius-md)] transition-colors"
        style={{ color: 'var(--amber)', backgroundColor: 'var(--amber-subtle)' }}
        title="添加备注"
      >
        <span className="flex flex-col items-center leading-tight">
          <span className="text-sm">+</span>
          <span className="text-[8px] -mt-0.5">备注</span>
        </span>
      </button>
      <button
        onClick={() => fileInputRef.current?.click()}
        className="flex items-center justify-center w-9 h-9 text-[10px] font-medium rounded-[var(--radius-md)] transition-colors"
        style={{ color: 'var(--sage)', backgroundColor: 'var(--sage-subtle)' }}
        title="添加参考图"
      >
        <span className="flex flex-col items-center leading-tight">
          <span className="text-sm">+</span>
          <span className="text-[8px] -mt-0.5">参考</span>
        </span>
      </button>
      <button
        onClick={() => addCompliance()}
        className="flex items-center justify-center w-9 h-9 text-[10px] font-medium rounded-[var(--radius-md)] transition-colors"
        style={{ color: 'var(--rose)', backgroundColor: 'var(--rose-subtle)' }}
        title="添加合规检查"
      >
        <span className="flex flex-col items-center leading-tight">
          <span className="text-sm">+</span>
          <span className="text-[8px] -mt-0.5">合规</span>
        </span>
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void handleUploadRef(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
