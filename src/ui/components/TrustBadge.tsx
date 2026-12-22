import React from 'react';
import { AlertTriangle, CheckCircle2, HelpCircle, ShieldAlert } from 'lucide-react';
import type { TrustLevel } from '../../core/types';
import { t, type ResolvedLocale } from '../../i18n';

interface TrustBadgeProps {
  level: TrustLevel;
  locale?: ResolvedLocale;
  title?: string;
}

export const TrustBadge: React.FC<TrustBadgeProps> = ({
  level,
  locale = 'zh-CN',
  title,
}) => {
  const Icon =
    level === 'exact' || level === 'high'
      ? CheckCircle2
      : level === 'ambiguous'
      ? HelpCircle
      : level === 'untrusted'
      ? ShieldAlert
      : AlertTriangle;

  const label =
    level === 'exact'
      ? t(locale, 'trustExact')
      : level === 'high'
      ? t(locale, 'trustHigh')
      : level === 'ambiguous'
      ? t(locale, 'trustAmbiguous')
      : t(locale, 'trustUntrusted');

  return (
    <span className={`mci-pill-badge mci-pill-${level}`} title={title}>
      <Icon size={12} />
      {label}
    </span>
  );
};
