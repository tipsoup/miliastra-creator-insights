import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Anchor, Check, Trash2 } from 'lucide-react';
import type { StitchedSeriesResult, SubscriberAnchor } from '../../core/types';
import { t, type ResolvedLocale } from '../../i18n';
import { AnimatedModal } from './AnimatedModal';

interface SubscriberHelpTriggerProps {
  locale: ResolvedLocale;
  stitched: StitchedSeriesResult | null;
  anchors: SubscriberAnchor[];
  onAddAnchor: (
    date: string,
    absoluteCount: number,
    note?: string,
    source?: 'manual' | 'probe'
  ) => Promise<void>;
  onDeleteAnchor: (anchorId: string) => Promise<void>;
  size?: number;
}

function distanceToRect(x: number, y: number, rect: DOMRect): number {
  const dx = Math.max(rect.left - x, 0, x - rect.right);
  const dy = Math.max(rect.top - y, 0, y - rect.bottom);
  return Math.hypot(dx, dy);
}

export const SubscriberHelpTrigger: React.FC<SubscriberHelpTriggerProps> = ({
  locale,
  stitched,
  anchors,
  onAddAnchor,
  onDeleteAnchor,
  size = 15,
}) => {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [hoverPos, setHoverPos] = useState<{ top: number; left: number } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [anchorDate, setAnchorDate] = useState<string>(
    () => stitched?.points.find((p) => p.isValid)?.date ?? ''
  );
  const [anchorVal, setAnchorVal] = useState<string>('0');
  const [anchorNote, setAnchorNote] = useState<string>('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!anchorDate) {
      const firstValid = stitched?.points.find((p) => p.isValid)?.date;
      if (firstValid) setAnchorDate(firstValid);
    }
  }, [stitched, anchorDate]);

  // Tight dismiss: close popover as soon as cursor leaves ? (> 16px) and popover (> 8px)
  useEffect(() => {
    if (!hoverPos || modalOpen) return;
    const onMove = (e: MouseEvent) => {
      const btnRect = btnRef.current?.getBoundingClientRect();
      const popRect = popoverRef.current?.getBoundingClientRect();
      const dBtn = btnRect ? distanceToRect(e.clientX, e.clientY, btnRect) : Infinity;
      const dPop = popRect ? distanceToRect(e.clientX, e.clientY, popRect) : Infinity;
      if (dBtn > 16 && dPop > 8) {
        setHoverPos(null);
      }
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, [hoverPos, modalOpen]);

  const showHoverAtButton = () => {
    if (modalOpen || !btnRef.current) return;
    const rect = btnRef.current.getBoundingClientRect();
    const popWidth = 248;
    const rawLeft = rect.right - popWidth + 14;
    const clampedLeft = Math.max(10, Math.min(window.innerWidth - popWidth - 10, rawLeft));
    const preferTop = rect.bottom + 6;
    const clampedTop =
      preferTop + 108 > window.innerHeight ? Math.max(10, rect.top - 102) : preferTop;
    setHoverPos({ top: clampedTop, left: clampedLeft });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(anchorVal);
    if (!anchorDate || !Number.isFinite(num)) return;
    setSaving(true);
    await onAddAnchor(anchorDate, Math.round(num), anchorNote.trim() || undefined, 'manual');
    setSaving(false);
    setAnchorNote('');
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        aria-label={t(locale, 'subscriberHelpModalTitle')}
        onMouseEnter={showHoverAtButton}
        onFocus={showHoverAtButton}
        onClick={(e) => {
          e.stopPropagation();
          setHoverPos(null);
          setModalOpen(true);
        }}
        style={{
          width: size,
          height: size,
          borderRadius: '50%',
          border: '1px solid var(--border-strong)',
          background: 'var(--bg-subtle)',
          color: 'var(--text-muted)',
          fontSize: Math.max(10, size - 4),
          fontWeight: 700,
          lineHeight: 1,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 0,
          marginTop: 2,
          cursor: 'pointer',
          flexShrink: 0,
          transition: 'border-color 0.14s ease, color 0.14s ease, background 0.14s ease',
        }}
      >
        ?
      </button>

      {hoverPos &&
        !modalOpen &&
        createPortal(
          <div
            ref={popoverRef}
            className="mci-panel mci-popover-anim"
            style={{
              position: 'fixed',
              top: hoverPos.top,
              left: hoverPos.left,
              width: 248,
              padding: '10px 12px',
              zIndex: 1100,
              boxShadow: 'var(--shadow-md)',
              background: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              fontSize: '0.8846rem',
              lineHeight: 1.5,
              pointerEvents: 'auto',
            }}
          >
            <div style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
              {t(locale, 'subscriberHelpHoverTitle')}
            </div>
            <div style={{ color: 'var(--text-secondary)' }}>
              {t(locale, 'subscriberHelpHoverBody')}
            </div>
          </div>,
          document.body
        )}

      <AnimatedModal
        open={modalOpen}
        title={
          <>
            <Anchor size={15} color="var(--accent)" />
            <span>{t(locale, 'subscriberHelpModalTitle')}</span>
          </>
        }
        onClose={() => setModalOpen(false)}
      >
        <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div
            className="mci-selectable"
            style={{
              fontSize: '0.9615rem',
              color: 'var(--text-secondary)',
              lineHeight: 1.6,
              padding: '10px 12px',
              borderRadius: 6,
              background: 'var(--bg-subtle)',
            }}
          >
            {t(locale, 'subscriberHelpAccuracyNote')}
          </div>

          <form
            onSubmit={(e) => void handleSave(e)}
            style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}
          >
            <input
              type="date"
              className="mci-input"
              value={anchorDate}
              onChange={(e) => setAnchorDate(e.target.value)}
              required
            />
            <input
              type="number"
              className="mci-input tnum"
              style={{ width: 96 }}
              placeholder={t(locale, 'anchorCountPlaceholder')}
              value={anchorVal}
              onChange={(e) => setAnchorVal(e.target.value)}
              required
            />
            <input
              type="text"
              className="mci-input"
              style={{ flex: 1, minWidth: 120 }}
              placeholder={t(locale, 'anchorNotePlaceholder')}
              value={anchorNote}
              onChange={(e) => setAnchorNote(e.target.value)}
            />
            <button type="submit" className="mci-btn mci-btn-primary" disabled={saving}>
              <Check size={13} /> {t(locale, 'anchorSaveBtn')}
            </button>
          </form>

          {anchors.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {anchors.map((a) => (
                <div
                  key={a.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '4px 10px',
                    borderRadius: 6,
                    background: 'var(--bg-subtle)',
                    fontSize: '0.9231rem',
                  }}
                >
                  <span className="tnum mci-selectable">
                    <b>{a.date}</b> = {a.absoluteCount}
                    {a.note ? ` (${a.note})` : ''}
                  </span>
                  <button
                    type="button"
                    className="mci-btn mci-btn-danger"
                    style={{ padding: '2px 5px' }}
                    onClick={() => void onDeleteAnchor(a.id)}
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </AnimatedModal>
    </>
  );
};
