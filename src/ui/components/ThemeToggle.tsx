import React from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../../core/types';
import { t, type ResolvedLocale } from '../../i18n';

interface ThemeToggleProps {
  mode: ThemeMode;
  onChange: (next: ThemeMode) => void;
  locale?: ResolvedLocale;
  compact?: boolean;
}

const ORDER: ThemeMode[] = ['system', 'light', 'dark'];

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  mode,
  onChange,
  locale = 'zh-CN',
  compact = false,
}) => {
  const nextMode = ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length];
  const Icon = mode === 'dark' ? Moon : mode === 'light' ? Sun : Monitor;
  const label =
    mode === 'dark'
      ? t(locale, 'themeDark')
      : mode === 'light'
      ? t(locale, 'themeLight')
      : t(locale, 'themeSystem');

  return (
    <button
      type="button"
      className="mci-btn"
      title={label}
      onClick={() => onChange(nextMode)}
      style={{ padding: compact ? '5px 8px' : '6px 10px' }}
    >
      <Icon size={14} />
      {!compact && <span>{label}</span>}
    </button>
  );
};
