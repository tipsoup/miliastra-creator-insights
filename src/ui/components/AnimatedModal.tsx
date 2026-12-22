import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface AnimatedModalProps {
  open: boolean;
  title: React.ReactNode;
  onClose: () => void;
  maxWidth?: number;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const AnimatedModal: React.FC<AnimatedModalProps> = ({
  open,
  title,
  onClose,
  maxWidth = 520,
  footer,
  children,
}) => {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
    } else if (rendered) {
      setClosing(true);
      const timer = setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 190);
      return () => clearTimeout(timer);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!rendered || closing) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rendered, closing, onClose]);

  if (!rendered) return null;

  return createPortal(
    <div
      className={`mci-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`mci-modal ${closing ? 'closing' : ''}`}
        style={{ maxWidth }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <span style={{ fontWeight: 700, fontSize: '1.0769rem', display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            {title}
          </span>
          <button
            type="button"
            className="mci-btn"
            style={{ padding: '4px 6px' }}
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>

        <div
          className="mci-scroll-list"
          style={{
            maxHeight: '72vh',
            overflowY: 'auto',
          }}
        >
          {children}
        </div>

        {footer && (
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 8,
              padding: '12px 16px',
              borderTop: '1px solid var(--border-subtle)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};
