// Prompt Diff 弹窗：左右分栏对比两个版本的 Prompt 差异，按行高亮增删

import { useMemo } from 'react';

interface Props {
  oldText: string;
  newText: string;
  oldLabel: string;
  newLabel: string;
  onClose: () => void;
}

interface DiffLine {
  type: 'same' | 'add' | 'del';
  text: string;
}

function computeDiff(oldLines: string[], newLines: string[]): { left: DiffLine[]; right: DiffLine[] } {
  const left: DiffLine[] = [];
  const right: DiffLine[] = [];
  const maxLen = Math.max(oldLines.length, newLines.length);
  let oi = 0;
  let ni = 0;

  while (oi < oldLines.length || ni < newLines.length) {
    if (oi < oldLines.length && ni < newLines.length && oldLines[oi] === newLines[ni]) {
      left.push({ type: 'same', text: oldLines[oi] });
      right.push({ type: 'same', text: newLines[ni] });
      oi++;
      ni++;
    } else {
      let found = false;
      for (let ahead = 1; ahead <= 5 && ni + ahead < newLines.length; ahead++) {
        if (oldLines[oi] === newLines[ni + ahead]) {
          for (let k = 0; k < ahead; k++) {
            left.push({ type: 'same', text: '' });
            right.push({ type: 'add', text: newLines[ni + k] });
          }
          ni += ahead;
          found = true;
          break;
        }
      }
      if (!found) {
        for (let ahead = 1; ahead <= 5 && oi + ahead < oldLines.length; ahead++) {
          if (oldLines[oi + ahead] === newLines[ni]) {
            for (let k = 0; k < ahead; k++) {
              left.push({ type: 'del', text: oldLines[oi + k] });
              right.push({ type: 'same', text: '' });
            }
            oi += ahead;
            found = true;
            break;
          }
        }
      }
      if (!found) {
        left.push({ type: 'del', text: oi < oldLines.length ? oldLines[oi] : '' });
        right.push({ type: 'add', text: ni < newLines.length ? newLines[ni] : '' });
        if (oi < oldLines.length) oi++;
        if (ni < newLines.length) ni++;
      }
    }
    if (left.length > maxLen + 100) break;
  }
  return { left, right };
}

export function PromptDiffModal({ oldText, newText, oldLabel, newLabel, onClose }: Props) {
  const { left, right } = useMemo(
    () => computeDiff(oldText.split('\n'), newText.split('\n')),
    [oldText, newText],
  );

  const lineClass = (type: DiffLine['type']) => {
    if (type === 'add') return 'rounded-[var(--radius-sm)]';
    if (type === 'del') return 'rounded-[var(--radius-sm)] line-through';
    return '';
  };

  const lineStyle = (type: DiffLine['type']): React.CSSProperties => {
    if (type === 'add') return { backgroundColor: 'var(--sage-subtle)', color: 'var(--sage)' };
    if (type === 'del') return { backgroundColor: 'var(--rose-subtle)', color: 'var(--rose)' };
    return { color: 'var(--text-primary)' };
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" style={{ backgroundColor: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(4px)' }} onClick={onClose}>
      <div
        className="w-[95%] max-w-[600px] max-h-[80vh] rounded-[var(--radius-lg)] shadow-2xl flex flex-col overflow-hidden animate-scale-in"
        style={{ backgroundColor: 'var(--surface-raised)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: '1px solid var(--border)' }}>
          <h3 className="text-[13px] font-semibold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display)' }}>Prompt 版本对比</h3>
          <button onClick={onClose} className="text-[13px]" style={{ color: 'var(--text-tertiary)' }}>x</button>
        </div>

        <div className="flex-1 overflow-auto">
          <div className="grid grid-cols-2 gap-0 min-w-0">
            <div style={{ borderRight: '1px solid var(--border)' }}>
              <div className="sticky top-0 px-3 py-1.5 text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)', backgroundColor: 'var(--surface-overlay)', borderBottom: '1px solid var(--border)', fontFamily: 'var(--font-display)' }}>
                {oldLabel}
              </div>
              <div className="px-3 py-2 space-y-0">
                {left.map((line, i) => (
                  <div key={i} className={`text-[11px] leading-5 px-1 ${lineClass(line.type)}`} style={lineStyle(line.type)}>
                    {line.text || '\u00A0'}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="sticky top-0 px-3 py-1.5 text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)', backgroundColor: 'var(--surface-overlay)', borderBottom: '1px solid var(--border)', fontFamily: 'var(--font-display)' }}>
                {newLabel}
              </div>
              <div className="px-3 py-2 space-y-0">
                {right.map((line, i) => (
                  <div key={i} className={`text-[11px] leading-5 px-1 ${lineClass(line.type)}`} style={lineStyle(line.type)}>
                    {line.text || '\u00A0'}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
