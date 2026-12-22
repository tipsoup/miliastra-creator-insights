import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface CustomSelectOption {
  value: string;
  label: string;
  hint?: string;
}

interface CustomSelectProps {
  value: string;
  options: CustomSelectOption[];
  onChange: (value: string) => void;
  prefixIcon?: React.ReactNode;
  compact?: boolean;
  minWidth?: number;
  align?: 'left' | 'right';
  disabled?: boolean;
  allowReselect?: boolean;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  options,
  onChange,
  prefixIcon,
  compact = false,
  minWidth,
  align = 'left',
  disabled = false,
  allowReselect = false,
}) => {
  const [open, setOpen] = useState(false);
  const [openAbove, setOpenAbove] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const selected = options.find((o) => o.value === value) ?? options[0] ?? null;

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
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

  const toggle = () => {
    if (disabled) return;
    if (!open && rootRef.current) {
      const rect = rootRef.current.getBoundingClientRect();
      setOpenAbove(window.innerHeight - rect.bottom < 220 && rect.top > 220);
    }
    setOpen((v) => !v);
  };

  return (
    <div ref={rootRef} style={{ position: 'relative', display: 'inline-block' }}>
      <button
        type="button"
        disabled={disabled}
        onClick={toggle}
        className="mci-btn"
        style={{
          padding: compact ? '4px 9px' : '5px 11px',
          gap: 7,
          fontSize: compact ? 11.5 : 12.5,
          borderRadius: 7,
          minWidth,
          justifyContent: 'space-between',
          borderColor: open ? 'var(--accent)' : undefined,
          background: open ? 'var(--bg-subtle)' : undefined,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
          {prefixIcon && <span style={{ display: 'inline-flex', color: 'var(--text-muted)' }}>{prefixIcon}</span>}
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontWeight: 500 }}>
            {selected?.label ?? value}
          </span>
        </span>
        <ChevronDown
          size={13}
          color="var(--text-muted)"
          style={{
            flexShrink: 0,
            transform: open ? 'rotate(180deg)' : 'rotate(0deg)',
            transition: 'transform 0.16s ease',
          }}
        />
      </button>

      {open && (
        <div
          className="mci-panel mci-popover-anim mci-scroll-list"
          style={{
            position: 'absolute',
            ...(openAbove ? { bottom: 'calc(100% + 5px)' } : { top: 'calc(100% + 5px)' }),
            ...(align === 'right' ? { right: 0 } : { left: 0 }),
            minWidth: Math.max(minWidth ?? 160, 168),
            maxHeight: 260,
            overflowY: 'auto',
            padding: 5,
            zIndex: 240,
            boxShadow: 'var(--shadow-md)',
            background: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
          }}
        >
          {options.map((opt) => {
            const isSel = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  setOpen(false);
                  if (!isSel || allowReselect) onChange(opt.value);
                }}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '6px 9px',
                  borderRadius: 6,
                  border: 'none',
                  background: isSel ? 'var(--accent-soft)' : 'transparent',
                  color: isSel ? 'var(--accent)' : 'var(--text-primary)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  fontSize: '0.9231rem',
                  fontWeight: isSel ? 600 : 500,
                  transition: 'background 0.12s ease, color 0.12s ease',
                }}
              >
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', whiteSpace: 'nowrap' }}>{opt.label}</span>
                  {opt.hint && (
                    <span style={{ display: 'block', fontSize: '0.8077rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                      {opt.hint}
                    </span>
                  )}
                </span>
                {isSel && <Check size={13} style={{ flexShrink: 0 }} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
