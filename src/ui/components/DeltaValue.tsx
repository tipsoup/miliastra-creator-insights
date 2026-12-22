import React from 'react';

interface DeltaValueProps {
  delta: number | null | undefined;
  display?: string;
  prefix?: string;
  fontSize?: number;
}

export const DeltaValue: React.FC<DeltaValueProps> = ({
  delta,
  display,
  prefix,
  fontSize = 12,
}) => {
  const scaledSize = `${(fontSize / 13).toFixed(4)}rem`;
  if (delta === null || delta === undefined || !Number.isFinite(delta)) {
    return (
      <span className="tnum" style={{ fontSize: scaledSize, color: 'var(--text-muted)' }}>
        {prefix ? `${prefix} ` : ''}-
      </span>
    );
  }

  if (delta === 0) {
    return (
      <span className="tnum" style={{ fontSize: scaledSize, color: 'var(--text-muted)' }}>
        {prefix ? `${prefix} ` : ''}0
      </span>
    );
  }

  const isUp = delta > 0;
  const color = isUp ? 'var(--delta-up)' : 'var(--delta-down)';
  const text = display
    ? display.replace(/^[+-]/, '')
    : String(Math.abs(Number(delta.toFixed(2))));

  return (
    <span
      className="tnum"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 3,
        fontSize: scaledSize,
        fontWeight: 600,
        color,
      }}
    >
      {prefix ? <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{prefix}</span> : null}
      <svg
        width="10"
        height="11"
        viewBox="0 0 10 12"
        fill="none"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        {isUp ? (
          <path
            d="M5.5 1.5L2 5.2H4.3C4.2 7.5 3.4 9.5 2 10.8C4.6 9.8 6 7.8 6.3 5.2H8.6L5.5 1.5Z"
            fill="currentColor"
          />
        ) : (
          <path
            d="M5.5 10.5L2 6.8H4.3C4.2 4.5 3.4 2.5 2 1.2C4.6 2.2 6 4.2 6.3 6.8H8.6L5.5 10.5Z"
            fill="currentColor"
          />
        )}
      </svg>
      <span>{text}</span>
    </span>
  );
};
