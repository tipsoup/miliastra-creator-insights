import React from 'react';

export interface TierVisualPalette {
  color: string;
  soft: string;
  border: string;
  badgeText: string;
}

export function getTierPalette(level: number, theme: 'light' | 'dark'): TierVisualPalette {
  const isDark = theme === 'dark';
  switch (Math.min(5, Math.max(1, level))) {
    case 1:
      return {
        color: isDark ? '#d98a4e' : '#b86f2d',
        soft: isDark ? 'rgba(217, 138, 78, 0.14)' : 'rgba(184, 111, 45, 0.1)',
        border: isDark ? 'rgba(217, 138, 78, 0.36)' : 'rgba(184, 111, 45, 0.3)',
        badgeText: isDark ? '#f2b179' : '#9a5a20',
      };
    case 2:
      return {
        color: isDark ? '#6c9bd2' : '#4a6fa5',
        soft: isDark ? 'rgba(108, 155, 210, 0.14)' : 'rgba(74, 111, 165, 0.1)',
        border: isDark ? 'rgba(108, 155, 210, 0.36)' : 'rgba(74, 111, 165, 0.3)',
        badgeText: isDark ? '#93bce8' : '#36588a',
      };
    case 3:
      return {
        color: isDark ? '#4b94f6' : '#2f7ae5',
        soft: isDark ? 'rgba(75, 148, 246, 0.15)' : 'rgba(47, 122, 229, 0.1)',
        border: isDark ? 'rgba(75, 148, 246, 0.38)' : 'rgba(47, 122, 229, 0.32)',
        badgeText: isDark ? '#7cb5ff' : '#1d64cc',
      };
    case 4:
      return {
        color: isDark ? '#8b7cf8' : '#5b5ce6',
        soft: isDark ? 'rgba(139, 124, 248, 0.15)' : 'rgba(91, 92, 230, 0.1)',
        border: isDark ? 'rgba(139, 124, 248, 0.38)' : 'rgba(91, 92, 230, 0.32)',
        badgeText: isDark ? '#b4a9fc' : '#4849d4',
      };
    case 5:
    default:
      return {
        color: isDark ? '#e6ac32' : '#c98a12',
        soft: isDark ? 'rgba(230, 172, 50, 0.16)' : 'rgba(201, 138, 18, 0.11)',
        border: isDark ? 'rgba(230, 172, 50, 0.4)' : 'rgba(201, 138, 18, 0.35)',
        badgeText: isDark ? '#f5cb6e' : '#9c6808',
      };
  }
}

interface TierCrestIconProps {
  level: number;
  size?: number;
  theme?: 'light' | 'dark';
}

export const TierCrestIcon: React.FC<TierCrestIconProps> = ({
  level,
  size = 24,
  theme = 'light',
}) => {
  const lv = Math.min(5, Math.max(1, level));
  const pal = getTierPalette(lv, theme);
  const gradId = `mci-crest-${lv}-${theme}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <defs>
        <linearGradient id={gradId} x1="10" y1="8" x2="38" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={pal.color} />
          <stop offset="100%" stopColor={pal.badgeText} />
        </linearGradient>
      </defs>

      {/* Minimalist double-ring medallion frame */}
      <circle cx="24" cy="24" r="21" fill={pal.soft} stroke={pal.border} strokeWidth="1.5" />
      <circle cx="24" cy="24" r="16.5" stroke={pal.color} strokeOpacity="0.35" strokeWidth="1" />

      {lv === 1 && (
        <path
          d="M24 13 L31 24 L24 35 L17 24 Z"
          fill={`url(#${gradId})`}
        />
      )}

      {lv === 2 && (
        <>
          <path
            d="M24 12 L34 24 L24 36 L14 24 Z"
            stroke={`url(#${gradId})`}
            strokeWidth="2.2"
            strokeLinejoin="round"
            fill={pal.soft}
          />
          <circle cx="24" cy="24" r="3.6" fill={`url(#${gradId})`} />
        </>
      )}

      {lv === 3 && (
        <>
          <path
            d="M24 11 L35 17.5 L35 30.5 L24 37 L13 30.5 L13 17.5 Z"
            stroke={`url(#${gradId})`}
            strokeWidth="2"
            strokeLinejoin="round"
            fill={pal.soft}
          />
          <path
            d="M24 15.5 L26.6 21.4 L32.5 24 L26.6 26.6 L24 32.5 L21.4 26.6 L15.5 24 L21.4 21.4 Z"
            fill={`url(#${gradId})`}
          />
        </>
      )}

      {lv === 4 && (
        <>
          <circle cx="24" cy="24" r="11.5" stroke={`url(#${gradId})`} strokeWidth="1.8" fill={pal.soft} />
          <path
            d="M24 12.5 L26.8 21.2 L35.5 24 L26.8 26.8 L24 35.5 L21.2 26.8 L12.5 24 L21.2 21.2 Z"
            fill={`url(#${gradId})`}
          />
          <circle cx="24" cy="24" r="2.2" fill="#ffffff" fillOpacity="0.9" />
        </>
      )}

      {lv === 5 && (
        <>
          <path
            d="M24 10 L27.6 17.6 L36 18.8 L29.8 24.6 L31.4 33 L24 28.8 L16.6 33 L18.2 24.6 L12 18.8 L20.4 17.6 Z"
            stroke={`url(#${gradId})`}
            strokeWidth="1.8"
            strokeLinejoin="round"
            fill={pal.soft}
          />
          <path
            d="M24 14.5 L26.4 21.6 L33.5 24 L26.4 26.4 L24 33.5 L21.6 26.4 L14.5 24 L21.6 21.6 Z"
            fill={`url(#${gradId})`}
          />
          <circle cx="24" cy="24" r="2.2" fill="#ffffff" />
        </>
      )}
    </svg>
  );
};
