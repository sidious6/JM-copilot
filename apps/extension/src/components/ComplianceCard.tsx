// 合规审查结果展示卡片

import { useState } from 'react';
import type { ComplianceResult } from '@aigc/shared';

type Props = {
  result: ComplianceResult;
  loading: boolean;
  onApplyRevised?: (revised: ComplianceResult['revised']) => void;
};

const RISK_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  low: { bg: 'var(--sage-subtle)', text: 'var(--sage)', label: '低风险' },
  medium: { bg: 'var(--amber-subtle)', text: 'var(--amber)', label: '中风险' },
  high: { bg: 'var(--rose-subtle)', text: 'var(--rose)', label: '高风险' },
};

const SEVERITY_STYLES: Record<string, { dot: string }> = {
  info: { dot: 'var(--sage)' },
  warning: { dot: 'var(--amber)' },
  error: { dot: 'var(--rose)' },
};

export function ComplianceCard({ result, loading, onApplyRevised }: Props) {
  const [expanded, setExpanded] = useState(false);

  if (loading) {
    return (
      <div
        className="p-3 rounded-[var(--radius-md)] flex items-center gap-2"
        style={{ backgroundColor: 'var(--surface-overlay)', border: '1px solid var(--border)' }}
      >
        <span
          className="w-2 h-2 rounded-full animate-pulse"
          style={{ backgroundColor: 'var(--accent)' }}
        />
        <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          合规审查中...
        </p>
      </div>
    );
  }

  if (!result) return null;

  const risk = RISK_STYLES[result.risk_level] || RISK_STYLES.low;
  const hasIssues = result.issues.length > 0;

  return (
    <div
      className="rounded-[var(--radius-md)] overflow-hidden"
      style={{ border: '1px solid var(--border)' }}
    >
      {/* Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between px-3 py-2 transition-colors"
        style={{ backgroundColor: risk.bg }}
      >
        <div className="flex items-center gap-2">
          <span
            className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full"
            style={{ backgroundColor: risk.text, color: 'var(--text-inverse)' }}
          >
            {risk.label}
          </span>
          <p className="text-[11px]" style={{ color: 'var(--text-primary)' }}>
            {hasIssues ? `${result.issues.length} 项合规建议` : '合规检查通过'}
          </p>
        </div>
        {hasIssues && (
          <svg
            className={`w-3.5 h-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
            style={{ color: 'var(--text-tertiary)' }}
            fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
          </svg>
        )}
      </button>

      {/* Summary */}
      {result.summary && (
        <div className="px-3 py-1.5" style={{ backgroundColor: 'var(--surface-overlay)' }}>
          <p className="text-[10px]" style={{ color: 'var(--text-tertiary)' }}>{result.summary}</p>
        </div>
      )}

      {/* Issues Detail */}
      {expanded && hasIssues && (
        <div className="px-3 py-2 space-y-2" style={{ backgroundColor: 'var(--surface-overlay)' }}>
          {result.issues.map((issue, idx) => {
            const sev = SEVERITY_STYLES[issue.severity] || SEVERITY_STYLES.info;
            return (
              <div key={idx} className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: sev.dot }} />
                  <span className="text-[10px] font-medium" style={{ color: 'var(--text-primary)' }}>
                    {issue.rule}
                  </span>
                </div>
                <div className="pl-3 space-y-0.5">
                  <p className="text-[10px] line-through" style={{ color: 'var(--text-tertiary)' }}>
                    {issue.original}
                  </p>
                  <p className="text-[10px]" style={{ color: 'var(--text-primary)' }}>
                    {issue.revised}
                  </p>
                </div>
              </div>
            );
          })}

          {/* Apply button */}
          {onApplyRevised && result.risk_level !== 'low' && (
            <button
              onClick={() => onApplyRevised(result.revised)}
              className="w-full py-1.5 text-[11px] font-medium rounded-[var(--radius-sm)] transition-colors"
              style={{
                backgroundColor: 'var(--accent-subtle)',
                color: 'var(--accent-text)',
                border: '1px solid var(--border)',
              }}
            >
              应用修复建议
            </button>
          )}
        </div>
      )}
    </div>
  );
}
