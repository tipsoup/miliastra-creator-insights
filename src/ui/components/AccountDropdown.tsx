import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { sanitizeAssetUrl } from '../../core/assetUrl';
import type { AccountProfile } from '../../core/types';
import { getRegionLabel, type ResolvedLocale } from '../../i18n';

const AccountAvatar: React.FC<{
  avatarUrl?: string;
  label: string;
  size: number;
}> = ({ avatarUrl, label, size }) => {
  const safeUrl = sanitizeAssetUrl(avatarUrl);
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [safeUrl]);

  if (safeUrl && !errored) {
    return (
      <img
        src={safeUrl}
        alt=""
        loading="lazy"
        draggable={false}
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          objectFit: 'cover',
          flexShrink: 0,
          background: 'var(--bg-subtle)',
        }}
      />
    );
  }

  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        background: 'var(--accent-soft)',
        color: 'var(--accent)',
        fontSize: `${(Math.max(10, Math.round(size * 0.5)) / 13).toFixed(4)}rem`,
        fontWeight: 700,
        display: 'grid',
        placeItems: 'center',
        flexShrink: 0,
      }}
    >
      {label.slice(0, 1).toUpperCase()}
    </span>
  );
};

interface AccountDropdownProps {
  accounts: AccountProfile[];
  activeKey: string | null;
  locale: ResolvedLocale;
  onChange: (accountKey: string) => void;
  compact?: boolean;
}

export const AccountDropdown: React.FC<AccountDropdownProps> = ({
  accounts,
  activeKey,
  locale,
  onChange,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const active = accounts.find((a) => a.accountKey === activeKey) ?? accounts[0] ?? null;

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, []);

  if (!active) return null;

  return (
    <div ref={rootRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="mci-btn"
        style={{
          padding: compact ? '2px 8px' : '5px 10px',
          gap: 7,
          fontSize: compact ? '0.8462rem' : '0.9615rem',
          borderRadius: 7,
          maxWidth: compact ? 185 : 260,
        }}
      >
        <AccountAvatar
          avatarUrl={active.avatarUrl}
          label={active.nickname || active.uid}
          size={compact ? 18 : 22}
        />
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            fontWeight: 600,
          }}
        >
          {active.nickname || `UID ${active.uid}`}
        </span>
        <span
          style={{
            padding: '1px 6px',
            borderRadius: 999,
            background: 'var(--bg-subtle)',
            color: 'var(--text-muted)',
            fontSize: '0.8077rem',
            flexShrink: 0,
          }}
        >
          {getRegionLabel(active.region, locale)}
        </span>
        <ChevronDown size={13} color="var(--text-muted)" />
      </button>

      {open && (
        <div
          className="mci-panel"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            minWidth: 230,
            padding: 5,
            zIndex: 200,
            boxShadow: 'var(--shadow-md)',
          }}
        >
          {accounts.map((acc) => {
            const isSelected = acc.accountKey === active.accountKey;
            return (
              <button
                key={acc.accountKey}
                type="button"
                onClick={() => {
                  setOpen(false);
                  if (!isSelected) onChange(acc.accountKey);
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '7px 9px',
                  borderRadius: 6,
                  border: 'none',
                  background: isSelected ? 'var(--accent-soft)' : 'transparent',
                  color: isSelected ? 'var(--accent)' : 'var(--text-primary)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontSize: '0.9231rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <AccountAvatar
                    avatarUrl={acc.avatarUrl}
                    label={acc.nickname || acc.uid}
                    size={22}
                  />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {acc.nickname || `UID ${acc.uid}`}
                    </div>
                    <div className="tnum" style={{ fontSize: '0.8462rem', color: 'var(--text-muted)' }}>
                      UID {acc.uid} · {getRegionLabel(acc.region, locale)}
                    </div>
                  </div>
                </div>
                {isSelected && <Check size={14} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
