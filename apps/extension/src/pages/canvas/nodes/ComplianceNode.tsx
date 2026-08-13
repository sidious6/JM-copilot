// 画布合规检查节点：分析所有分镜的合规性

import { useCallback, useState } from 'react';
import { Handle, Position } from '@xyflow/react';
import { useCanvasStore } from '../store/canvas-store';
import { continueChat } from '@/lib/api';
import type { ComplianceNodeData, ShotNodeData } from '../types';
import type { SSEEvent } from '@aigc/shared';
import type { CanvasComplianceResult } from '@aigc/shared';

type Props = {
  id: string;
  data: ComplianceNodeData;
  selected?: boolean;
};

const RISK_COLORS: Record<string, { bg: string; text: string; label: string }> = {
  low: { bg: 'var(--sage-subtle)', text: 'var(--sage)', label: '低风险' },
  medium: { bg: 'var(--amber-subtle)', text: 'var(--amber)', label: '中风险' },
  high: { bg: 'var(--rose-subtle)', text: 'var(--rose)', label: '高风险' },
};

function tryParseComplianceResult(text: string): CanvasComplianceResult | null {
  try {
    const parsed = JSON.parse(text.trim());
    if (parsed.risk_level && Array.isArray(parsed.shot_issues)) return parsed;
  } catch {
    const match = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (match) {
      try {
        const p = JSON.parse(match[1].trim());
        if (p.risk_level && Array.isArray(p.shot_issues)) return p;
      } catch { /* ignore */ }
    }
  }
  return null;
}

export function ComplianceNodeComponent({ id, data, selected }: Props) {
  const updateCompliance = useCanvasStore((s) => s.updateCompliance);
  const getShotNodes = useCanvasStore((s) => s.getShotNodes);
  const conversationId = useCanvasStore((s) => s.conversationId);
  const setHighlightedNodeIds = useCanvasStore((s) => s.setHighlightedNodeIds);
  const [expanded, setExpanded] = useState(false);

  const handleCheck = useCallback(() => {
    const shotNodes = getShotNodes();
    if (shotNodes.length === 0) return;

    const cid = conversationId;
    if (!cid) return;

    const context = shotNodes.map((n) => {
      const d = n.data as ShotNodeData;
      return {
        node_id: n.id,
        shot: d.shotNumber,
        scale: d.scale,
        camera: d.camera,
        description: d.description,
        voiceover: d.voiceover,
        sound: d.sound,
        duration: d.duration,
      };
    });

    updateCompliance(id, { status: 'checking', result: null });

    let fullText = '';
    continueChat(
      cid,
      `请对以下分镜进行合规审查:\n${JSON.stringify(context, null, 2)}`,
      'compliance_check',
      (event: SSEEvent) => {
        if (event.type === 'message.delta') {
          fullText += event.delta;
        }
        if (event.type === 'message.end') {
          const result = tryParseComplianceResult(fullText);
          if (result) {
            updateCompliance(id, {
              status: 'done',
              result,
              lastCheckedAt: new Date().toISOString(),
            });
          } else {
            updateCompliance(id, { status: 'error' });
          }
        }
        if (event.type === 'error') {
          updateCompliance(id, { status: 'error' });
        }
      },
      () => {},
      () => { updateCompliance(id, { status: 'error' }); },
    );
  }, [id, conversationId, getShotNodes, updateCompliance]);

  const risk = data.result ? RISK_COLORS[data.result.risk_level] || RISK_COLORS.low : null;

  return (
    <div
      className="rounded-[var(--radius-lg)] overflow-hidden shadow-md min-w-[220px] max-w-[280px]"
      style={{
        backgroundColor: 'var(--surface-raised)',
        border: selected ? '2px solid var(--accent)' : '1px solid var(--border)',
      }}
    >
      <Handle type="target" position={Position.Left} style={{ background: 'var(--rose)' }} />

      {/* Header */}
      <div className="px-3 py-2 flex items-center gap-2" style={{ backgroundColor: 'var(--rose-subtle)' }}>
        <svg className="w-4 h-4" style={{ color: 'var(--rose)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
        </svg>
        <span className="text-[12px] font-semibold" style={{ color: 'var(--rose)' }}>
          合规检查
        </span>
        {risk && (
          <span
            className="text-[9px] font-medium px-1.5 py-0.5 rounded-full ml-auto"
            style={{ backgroundColor: risk.text, color: 'var(--text-inverse)' }}
          >
            {risk.label}
          </span>
        )}
      </div>

      {/* Body */}
      <div className="px-3 py-2 space-y-2">
        {data.status === 'idle' && (
          <button
            onClick={handleCheck}
            className="w-full py-2 text-[11px] font-medium rounded-[var(--radius-sm)] transition-colors"
            style={{ backgroundColor: 'var(--rose-subtle)', color: 'var(--rose)', border: '1px solid var(--border)' }}
          >
            开始检查
          </button>
        )}

        {data.status === 'checking' && (
          <div className="flex items-center gap-2 py-2">
            <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: 'var(--rose)' }} />
            <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>正在分析分镜合规性...</span>
          </div>
        )}

        {data.status === 'error' && (
          <div className="space-y-1.5">
            <p className="text-[11px]" style={{ color: 'var(--rose)' }}>检查失败</p>
            <button
              onClick={handleCheck}
              className="text-[10px] px-2 py-1 rounded-[var(--radius-sm)]"
              style={{ color: 'var(--accent-text)', border: '1px solid var(--border)' }}
            >
              重试
            </button>
          </div>
        )}

        {data.status === 'done' && data.result && (
          <div className="space-y-1.5">
            <p className="text-[10px]" style={{ color: 'var(--text-secondary)' }}>
              {data.result.overall_summary}
            </p>

            {data.result.shot_issues.length > 0 && (
              <>
                <button
                  onClick={() => setExpanded(!expanded)}
                  className="text-[10px] font-medium flex items-center gap-1"
                  style={{ color: 'var(--accent-text)' }}
                >
                  {data.result.shot_issues.length} 个分镜有问题
                  <svg className={`w-3 h-3 transition-transform ${expanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {expanded && (
                  <div className="space-y-1.5">
                    {data.result.shot_issues.map((si) => (
                      <button
                        key={si.node_id}
                        onClick={() => setHighlightedNodeIds([si.node_id])}
                        className="w-full text-left p-1.5 rounded-[var(--radius-sm)] hover:opacity-80"
                        style={{ backgroundColor: 'var(--surface-overlay)', border: '1px solid var(--border)' }}
                      >
                        <p className="text-[10px] font-medium" style={{ color: 'var(--text-primary)' }}>
                          分镜 {si.shot_number}
                        </p>
                        {si.issues.map((issue, idx) => (
                          <p key={idx} className="text-[9px]" style={{ color: 'var(--text-tertiary)' }}>
                            {issue.description}
                          </p>
                        ))}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {data.result.shot_issues.length === 0 && (
              <p className="text-[10px] font-medium" style={{ color: 'var(--sage)' }}>
                所有分镜合规检查通过
              </p>
            )}

            {/* Re-check button */}
            <button
              onClick={handleCheck}
              className="text-[10px] px-2 py-1 rounded-[var(--radius-sm)]"
              style={{ color: 'var(--text-secondary)', border: '1px solid var(--border)' }}
            >
              重新检查
            </button>

            {data.lastCheckedAt && (
              <p className="text-[9px]" style={{ color: 'var(--text-tertiary)' }}>
                {new Date(data.lastCheckedAt).toLocaleTimeString()}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
