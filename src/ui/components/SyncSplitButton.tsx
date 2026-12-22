import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Database, RefreshCw } from 'lucide-react';
import { t, type ResolvedLocale } from '../../i18n';

interface SyncSplitButtonProps {
  locale: ResolvedLocale;
  minimalMode: boolean;
  syncing: boolean;
  stageCount?: number;
  onSyncBasic: () => void;
  onSyncFull: () => void;
  lastSyncAt?: number;
  lastFullSyncAt?: number;
}

function formatSyncTime(ts?: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const SyncSplitButton: React.FC<SyncSplitButtonProps> = ({
  locale,
  minimalMode,
  syncing,
  stageCount = 0,
  onSyncBasic,
  onSyncFull,
  lastSyncAt,
  lastFullSyncAt,
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (minimalMode) {
    return (
      <button
        type="button"
        className="mci-btn mci-btn-primary"
        onClick={onSyncBasic}
        disabled={syncing}
        title={t(locale, 'syncBasicDesc')}
      >
        <RefreshCw size={13} className={syncing ? 'mci-spin' : ''} />
        {syncing ? t(locale, 'syncing') : t(locale, 'syncNow')}
      </button>
    );
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-flex', alignItems: 'stretch' }}>
      <button
        type="button"
        className="mci-btn mci-btn-primary"
        onClick={() => {
          setOpen(false);
          onSyncBasic();
        }}
        disabled={syncing}
        title={t(locale, 'syncBasicDesc')}
        style={{
          borderTopRightRadius: 0,
          borderBottomRightRadius: 0,
          paddingRight: 10,
        }}
      >
        <RefreshCw size={13} className={syncing ? 'mci-spin' : ''} />
        {syncing ? t(locale, 'syncing') : t(locale, 'syncNow')}
      </button>
      <button
        type="button"
        className="mci-btn mci-btn-primary"
        onClick={() => setOpen((v) => !v)}
        disabled={syncing}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t(locale, 'syncFullTitle')}
        style={{
          borderTopLeftRadius: 0,
          borderBottomLeftRadius: 0,
          borderLeft: '1px solid rgba(255, 255, 255, 0.22)',
          paddingLeft: 7,
          paddingRight: 7,
        }}
      >
        <ChevronDown
          size={13}
          style={{
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.16s ease',
          }}
        />
      </button>

      {open && (
        <div
          className="mci-panel mci-popover-anim"
          role="menu"
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            right: 0,
            width: 280,
            padding: 6,
            zIndex: 80,
            boxShadow: 'var(--shadow-md)',
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          <button
            type="button"
            role="menuitem"
            className="mci-nav-item"
            onClick={() => {
              setOpen(false);
              onSyncBasic();
            }}
            style={{
              alignItems: 'flex-start',
              flexDirection: 'column',
              gap: 3,
              padding: '8px 10px',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: '0.9615rem' }}>
                <RefreshCw size={12} />
                {t(locale, 'syncBasicTitle')}
              </span>
              <span style={{ fontSize: '0.8077rem', color: 'var(--text-muted)' }}>
                {formatSyncTime(lastSyncAt)}
              </span>
            </div>
            <span style={{ fontSize: '0.8462rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
              {t(locale, 'syncBasicDesc')}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="mci-nav-item"
            onClick={() => {
              setOpen(false);
              onSyncFull();
            }}
            style={{
              alignItems: 'flex-start',
              flexDirection: 'column',
              gap: 3,
              padding: '8px 10px',
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: '0.9615rem' }}>
                <Database size={12} />
                {t(locale, 'syncFullTitle')}
              </span>
              <span style={{ fontSize: '0.8077rem', color: 'var(--text-muted)' }}>
                {formatSyncTime(lastFullSyncAt)}
              </span>
            </div>
            <span style={{ fontSize: '0.8462rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
              {t(locale, 'syncFullDesc', { count: stageCount })}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};
