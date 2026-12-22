import React from 'react';
import { AlertCircle, AlertTriangle, ArrowUpCircle, Info } from 'lucide-react';
import type { HealthLogEntry } from '../../core/types';
import { t, type ResolvedLocale } from '../../i18n';

interface HealthBannerProps {
  logs: HealthLogEntry[];
  locale?: ResolvedLocale;
  onViewDetails?: () => void;
  compact?: boolean;
}

export const HealthBanner: React.FC<HealthBannerProps> = ({
  logs,
  locale = 'zh-CN',
  onViewDetails,
  compact = false,
}) => {
  const actionable = logs.filter((l) => l.severity !== 'info');
  if (actionable.length === 0) return null;

  const priority = ['upgrade_required', 'error', 'warning'] as const;
  const top =
    priority
      .map((sev) => actionable.find((l) => l.severity === sev))
      .find(Boolean) ?? actionable[0];

  const Icon =
    top.severity === 'upgrade_required'
      ? ArrowUpCircle
      : top.severity === 'error'
      ? AlertCircle
      : top.severity === 'warning'
      ? AlertTriangle
      : Info;

  const bg =
    top.severity === 'upgrade_required' || top.severity === 'error'
      ? 'var(--danger-soft)'
      : 'var(--warning-soft)';
  const fg =
    top.severity === 'upgrade_required' || top.severity === 'error'
      ? 'var(--danger)'
      : 'var(--warning)';

  return (
    <div
      style={{
        display: 'flex',
        alignItems: compact ? 'center' : 'flex-start',
        justifyContent: 'space-between',
        gap: 10,
        padding: compact ? '8px 10px' : '10px 14px',
        borderRadius: 8,
        background: bg,
        color: fg,
        border: `1px solid ${fg}33`,
        fontSize: compact ? 12 : 12.5,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, minWidth: 0 }}>
        <Icon size={16} style={{ flexShrink: 0, marginTop: 1 }} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 600 }}>{top.title}</div>
          {!compact && (
            <div style={{ opacity: 0.9, marginTop: 2, wordBreak: 'break-word' }}>
              {top.detail}
            </div>
          )}
        </div>
      </div>
      {onViewDetails && (
        <button
          type="button"
          className="mci-btn"
          style={{
            padding: '4px 8px',
            fontSize: '0.8462rem',
            flexShrink: 0,
            borderColor: `${fg}44`,
            color: fg,
            background: 'transparent',
          }}
          onClick={onViewDetails}
        >
          {t(locale, 'viewDiagnostics')}
        </button>
      )}
    </div>
  );
};
