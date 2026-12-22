import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { t, type ResolvedLocale } from '../../i18n';

interface CalendarDatePickerProps {
  value: string;
  availableDates: string[];
  otherDate?: string;
  locale: ResolvedLocale;
  onChange: (date: string) => void;
}

const WEEKDAY_LABELS: Record<ResolvedLocale, string[]> = {
  'zh-CN': ['一', '二', '三', '四', '五', '六', '日'],
  'zh-TW': ['一', '二', '三', '四', '五', '六', '日'],
  en: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
  ja: ['月', '火', '水', '木', '金', '土', '日'],
  ko: ['월', '화', '수', '목', '금', '토', '일'],
  ru: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  fr: ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'],
  de: ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'],
  es: ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'],
  pt: ['Se', 'Te', 'Qu', 'Qu', 'Se', 'Sá', 'Do'],
};

function parseIsoParts(iso: string): { year: number; month: number; day: number } {
  const [y, m, d] = iso.split('-').map((n) => Number(n));
  return {
    year: Number.isFinite(y) && y > 2000 ? y : 2026,
    month: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 1,
    day: Number.isFinite(d) && d >= 1 && d <= 31 ? d : 1,
  };
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const CalendarDatePicker: React.FC<CalendarDatePickerProps> = ({
  value,
  availableDates,
  otherDate,
  locale,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(true);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const initialParts = parseIsoParts(value || availableDates[availableDates.length - 1] || '2026-12-01');
  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);

  useEffect(() => {
    if (value) {
      const p = parseIsoParts(value);
      setViewYear(p.year);
      setViewMonth(p.month);
    }
  }, [value]);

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
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const availableSet = useMemo(() => new Set(availableDates), [availableDates]);
  const earliest = availableDates[0] ?? '';
  const latest = availableDates[availableDates.length - 1] ?? '';

  const rangeBounds = useMemo(() => {
    if (!value || !otherDate) return null;
    return value <= otherDate ? [value, otherDate] : [otherDate, value];
  }, [value, otherDate]);

  const cells = useMemo(() => {
    const firstDayUtc = new Date(Date.UTC(viewYear, viewMonth - 1, 1));
    // Convert Sunday=0..Saturday=6 to Monday=0..Sunday=6
    const startOffset = (firstDayUtc.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
    const out: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < startOffset; i += 1) {
      out.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      out.push({ day: d, iso: toIsoDate(viewYear, viewMonth, d) });
    }
    return out;
  }, [viewYear, viewMonth]);

  const shiftMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setViewYear(y);
    setViewMonth(m);
  };

  const toggleOpen = () => {
    if (!open && wrapRef.current) {
      const rect = wrapRef.current.getBoundingClientRect();
      setOpenAbove(rect.top > 310);
    }
    setOpen((v) => !v);
  };

  const weekdays = WEEKDAY_LABELS[locale] ?? WEEKDAY_LABELS.en;

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        className="mci-btn tnum"
        onClick={toggleOpen}
        style={{
          padding: '4px 10px',
          fontSize: '0.9231rem',
          borderColor: open ? 'var(--accent)' : undefined,
        }}
      >
        <Calendar size={13} color="var(--accent)" />
        <span>{value || '-'}</span>
      </button>

      {open && (
        <div
          className="mci-panel"
          style={{
            position: 'absolute',
            left: 0,
            ...(openAbove ? { bottom: 'calc(100% + 6px)' } : { top: 'calc(100% + 6px)' }),
            width: 268,
            padding: 12,
            zIndex: 80,
            boxShadow: 'var(--shadow-md)',
            background: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
          }}
        >
          {/* Month Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 8,
            }}
          >
            <button
              type="button"
              className="mci-btn"
              style={{ padding: '3px 6px' }}
              onClick={() => shiftMonth(-1)}
            >
              <ChevronLeft size={14} />
            </button>
            <span className="tnum" style={{ fontWeight: 700, fontSize: '1rem' }}>
              {viewYear}-{String(viewMonth).padStart(2, '0')}
            </span>
            <button
              type="button"
              className="mci-btn"
              style={{ padding: '3px 6px' }}
              onClick={() => shiftMonth(1)}
            >
              <ChevronRight size={14} />
            </button>
          </div>

          {/* Weekday Row */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: 2,
              marginBottom: 4,
              textAlign: 'center',
              fontSize: '0.8077rem',
              fontWeight: 600,
              color: 'var(--text-muted)',
            }}
          >
            {weekdays.map((w) => (
              <div key={w} style={{ padding: '2px 0' }}>
                {w}
              </div>
            ))}
          </div>

          {/* Day Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: 2,
            }}
          >
            {cells.map((cell, idx) => {
              if (!cell.day || !cell.iso) {
                return <div key={`empty-${idx}`} style={{ height: 30 }} />;
              }
              const isAvailable = availableSet.has(cell.iso);
              const isSelected = cell.iso === value;
              const isOther = cell.iso === otherDate;
              const inBetween =
                rangeBounds !== null &&
                cell.iso > rangeBounds[0] &&
                cell.iso < rangeBounds[1];

              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={!isAvailable}
                  onClick={() => {
                    onChange(cell.iso!);
                    setOpen(false);
                  }}
                  className="tnum"
                  style={{
                    position: 'relative',
                    height: 30,
                    borderRadius: 5,
                    border: isOther && !isSelected
                      ? '1px solid var(--accent)'
                      : '1px solid transparent',
                    background: isSelected
                      ? 'var(--accent)'
                      : inBetween
                      ? 'var(--accent-soft)'
                      : 'transparent',
                    color: isSelected
                      ? '#ffffff'
                      : isAvailable
                      ? 'var(--text-primary)'
                      : 'var(--text-muted)',
                    opacity: isAvailable ? 1 : 0.3,
                    fontWeight: isSelected || isOther ? 700 : isAvailable ? 500 : 400,
                    fontSize: '0.8846rem',
                    cursor: isAvailable ? 'pointer' : 'not-allowed',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                    transition: 'background 0.12s ease',
                  }}
                >
                  <span>{cell.day}</span>
                  {isAvailable && !isSelected && (
                    <span
                      style={{
                        width: 3,
                        height: 3,
                        borderRadius: '50%',
                        background: 'var(--accent)',
                        marginTop: 1,
                      }}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Quick Jump Footer */}
          {availableDates.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 8,
                paddingTop: 8,
                borderTop: '1px solid var(--border-subtle)',
                fontSize: '0.8462rem',
              }}
            >
              <button
                type="button"
                className="mci-btn"
                style={{ padding: '2px 7px', fontSize: '0.8462rem' }}
                onClick={() => {
                  onChange(earliest);
                  setOpen(false);
                }}
              >
                {t(locale, 'calendarEarliest')}
              </button>
              <button
                type="button"
                className="mci-btn"
                style={{ padding: '2px 7px', fontSize: '0.8462rem' }}
                onClick={() => {
                  onChange(latest);
                  setOpen(false);
                }}
              >
                {t(locale, 'calendarLatest')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
