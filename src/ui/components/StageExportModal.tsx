import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { matchesStageQuery } from '../../core/pinyinSearch';
import type { StageInfoRecord } from '../../core/types';
import { t, type ResolvedLocale } from '../../i18n';
import { AnimatedModal } from './AnimatedModal';
import { StageCover } from './StageCover';

interface StageExportModalProps {
  open: boolean;
  stages: StageInfoRecord[];
  locale: ResolvedLocale;
  onConfirm: (selectedStageIds: string[]) => void;
  onClose: () => void;
}

const MODAL_PAGE_SIZE = 8;

export const StageExportModal: React.FC<StageExportModalProps> = ({
  open,
  stages,
  locale,
  onConfirm,
  onClose,
}) => {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(stages.map((s) => s.stageId))
  );
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (open) {
      setSelectedIds(new Set(stages.map((s) => s.stageId)));
      setQuery('');
      setPage(1);
    }
  }, [open, stages]);

  const filtered = useMemo(
    () => stages.filter((s) => matchesStageQuery(s.stageName, s.stageId, query)),
    [stages, query]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / MODAL_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(() => {
    const start = (safePage - 1) * MODAL_PAGE_SIZE;
    return filtered.slice(start, start + MODAL_PAGE_SIZE);
  }, [filtered, safePage]);

  useEffect(() => {
    setPage(1);
  }, [query]);

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllFiltered = () =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const s of filtered) next.add(s.stageId);
      return next;
    });

  const invertFiltered = () =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const s of filtered) {
        if (next.has(s.stageId)) next.delete(s.stageId);
        else next.add(s.stageId);
      }
      return next;
    });

  return (
    <AnimatedModal
      open={open}
      title={t(locale, 'stageExportTitle')}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="mci-btn" onClick={onClose}>
            {t(locale, 'cancel')}
          </button>
          <button
            type="button"
            className="mci-btn mci-btn-primary"
            disabled={selectedIds.size === 0}
            onClick={() => onConfirm(Array.from(selectedIds))}
          >
            {t(locale, 'confirmExport', { count: selectedIds.size })}
          </button>
        </>
      }
    >
      <div
        style={{
          padding: '10px 16px',
          borderBottom: '1px solid var(--border-subtle)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="mci-btn" style={{ padding: '3px 9px', fontSize: '0.8846rem' }} onClick={selectAllFiltered}>
            {t(locale, 'selectAll')}
          </button>
          <button type="button" className="mci-btn" style={{ padding: '3px 9px', fontSize: '0.8846rem' }} onClick={invertFiltered}>
            {t(locale, 'invertSelection')}
          </button>
        </div>

        {stages.length > MODAL_PAGE_SIZE && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Search size={13} color="var(--text-muted)" />
            <input
              type="text"
              className="mci-input"
              style={{ width: 170, padding: '4px 8px', fontSize: '0.8846rem' }}
              placeholder={t(locale, 'pinyinSearchPlaceholder')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onCompositionUpdate={(e) => setQuery(e.currentTarget.value)}
              onCompositionEnd={(e) => setQuery(e.currentTarget.value)}
            />
          </div>
        )}
      </div>

      <div
        className="mci-scroll-list"
        style={{ maxHeight: 330, overflowY: 'auto', padding: '10px 16px', display: 'flex', flexDirection: 'column', gap: 8 }}
      >
        {paged.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 18, color: 'var(--text-muted)', fontSize: '0.9231rem' }}>-</div>
        ) : (
          paged.map((st) => (
            <label
              key={st.stageId}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '7px 10px',
                borderRadius: 6,
                border: '1px solid var(--border-subtle)',
                background: selectedIds.has(st.stageId) ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                cursor: 'pointer',
                flexShrink: 0,
                transition: 'background 0.14s ease, border-color 0.14s ease',
              }}
            >
              <input
                type="checkbox"
                checked={selectedIds.has(st.stageId)}
                onChange={() => toggle(st.stageId)}
                style={{ accentColor: 'var(--accent)' }}
              />
              <StageCover coverUrl={st.coverUrl} stageName={st.stageName} width={52} height={30} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: '0.9615rem' }}>{st.stageName}</div>
                <div className="tnum" style={{ fontSize: '0.8462rem', color: 'var(--text-muted)' }}>
                  ID: {st.stageId}
                </div>
              </div>
            </label>
          ))
        )}
      </div>

      {totalPages > 1 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '8px 16px',
            borderTop: '1px solid var(--border-subtle)',
            fontSize: '0.8846rem',
            color: 'var(--text-secondary)',
          }}
        >
          <span className="tnum">
            {t(locale, 'pageInfo', { page: safePage, total: totalPages })}
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="mci-btn"
              style={{ padding: '2px 7px' }}
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft size={13} />
            </button>
            <button
              type="button"
              className="mci-btn"
              style={{ padding: '2px 7px' }}
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      )}
    </AnimatedModal>
  );
};
