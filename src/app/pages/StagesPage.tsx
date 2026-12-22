import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Pin, PinOff, Search, Star } from 'lucide-react';
import { isPinyinLoaded, matchesStageQuery, preloadPinyin } from '../../core/pinyinSearch';
import {
  formatMetricPoint,
  formatSignedDelta,
  formatUnixTimestamp,
  scaleMetricValue,
} from '../../core/precision';
import type { DashboardSnapshot, PendingBookmarkDetail, StoredMetricPoint } from '../../core/types';
import { sendRuntimeMessage } from '../../extension/protocol';
import { t, type ResolvedLocale } from '../../i18n';
import { CustomSelect } from '../../ui/components/CustomSelect';
import { DeltaValue } from '../../ui/components/DeltaValue';
import { StageCover } from '../../ui/components/StageCover';
import { setStageDragPreview } from '../../ui/dragPreview';

interface StagesPageProps {
  snapshot: DashboardSnapshot;
  locale: ResolvedLocale;
  transitionStageId?: string | null;
  pinnedStageIds?: Set<string>;
  onTogglePinStage?: (stageId: string) => void;
  onSelectStage: (stageId: string, metric?: string) => void;
}

const STAGES_PAGE_SIZE = 10;

export const StagesPage: React.FC<StagesPageProps> = ({
  snapshot,
  locale,
  transitionStageId,
  pinnedStageIds,
  onTogglePinStage,
  onSelectStage,
}) => {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'hot' | 'good' | 'time'>('hot');
  const [page, setPage] = useState(1);
  const [pinyinVersion, setPinyinVersion] = useState(0);
  const [pendingBookmarks, setPendingBookmarks] = useState<PendingBookmarkDetail[]>([]);
  const [pendingOpen, setPendingOpen] = useState(false);

  const activeAccountKey = snapshot.activeAccount?.accountKey ?? '';

  const ensurePinyin = () => {
    if (isPinyinLoaded()) return;
    void preloadPinyin().then((ok) => {
      if (ok) setPinyinVersion((v) => v + 1);
    });
  };

  useEffect(() => {
    if (locale === 'zh-CN' || locale === 'zh-TW') {
      ensurePinyin();
    }
  }, [locale]);

  useEffect(() => {
    if (!activeAccountKey) {
      setPendingBookmarks([]);
      return;
    }
    let cancelled = false;
    void sendRuntimeMessage<PendingBookmarkDetail[]>({
      type: 'GET_ACCOUNT_PENDING_BOOKMARKS',
      accountKey: activeAccountKey,
    }).then((res) => {
      if (!cancelled && res.ok && Array.isArray(res.data)) {
        setPendingBookmarks(res.data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeAccountKey]);

  const handleMarkBookmarkDone = async (item: PendingBookmarkDetail) => {
    const res = await sendRuntimeMessage({
      type: 'SET_REVIEW_BOOKMARK',
      bookmark: {
        id: item.id,
        accountKey: item.accountKey,
        stageId: item.stageId,
        replyId: item.replyId,
        status: 'done',
        note: item.note || undefined,
        createdAt: item.updatedAt,
        updatedAt: Date.now(),
      },
    });
    if (res.ok) {
      setPendingBookmarks((prev) => prev.filter((b) => b.id !== item.id));
    }
  };

  // Index last 2 archived days per stage to derive deltas when get_stage_list returns delta_invalid=true
  const stageFallbackDeltas = useMemo(() => {
    const byStage = new Map<string, Array<{ date: string; metrics: Record<string, StoredMetricPoint> }>>();
    for (const ds of snapshot.dailyStage) {
      const list = byStage.get(ds.stageId) ?? [];
      list.push({ date: ds.date, metrics: ds.metrics });
      byStage.set(ds.stageId, list);
    }
    const out = new Map<string, Record<string, { delta: number | null; display: string }>>();
    for (const [sid, days] of byStage.entries()) {
      days.sort((a, b) => a.date.localeCompare(b.date));
      const latest = days[days.length - 1];
      const prev = days[days.length - 2];
      const rec: Record<string, { delta: number | null; display: string }> = {};
      if (latest && prev) {
        for (const k of Object.keys(latest.metrics)) {
          const curPt = latest.metrics[k];
          const prevPt = prev.metrics[k];
          if (curPt && prevPt && !curPt.curInvalid && !prevPt.curInvalid) {
            const v1 = scaleMetricValue(curPt.rawCur, curPt.valueType);
            const v0 = scaleMetricValue(prevPt.rawCur, prevPt.valueType);
            if (v1 !== null && v0 !== null) {
              const diff = v1 - v0;
              const isPct = curPt.valueType === 'METRIC_VALUE_TYPE_PER_TEN_THOUSAND';
              const isSec = curPt.valueType === 'METRIC_VALUE_TYPE_SECOND';
              const disp = isPct
                ? formatSignedDelta(diff, 2, '%')
                : isSec
                ? formatSignedDelta(diff, 0, 's')
                : formatSignedDelta(diff, Number.isInteger(diff) ? 0 : 2);
              rec[k] = { delta: diff, display: disp };
            }
          }
        }
      }
      out.set(sid, rec);
    }
    return out;
  }, [snapshot.dailyStage]);

  const filtered = useMemo(() => {
    const list = snapshot.stages.filter((s) =>
      matchesStageQuery(s.stageName, s.stageId, query)
    );
    return list.sort((a, b) => {
      if (sortBy === 'hot') {
        return (
          (b.latestStats.METRIC_STAGE_TYPE_STAGE_HOT_SCORE?.rawCur ?? -1) -
          (a.latestStats.METRIC_STAGE_TYPE_STAGE_HOT_SCORE?.rawCur ?? -1)
        );
      }
      if (sortBy === 'good') {
        return (
          (b.latestStats.METRIC_STAGE_TYPE_GOOD_RATE?.rawCur ?? -1) -
          (a.latestStats.METRIC_STAGE_TYPE_GOOD_RATE?.rawCur ?? -1)
        );
      }
      return (b.latestOnlineTime ?? 0) - (a.latestOnlineTime ?? 0);
    });
  }, [snapshot.stages, query, sortBy, pinyinVersion]);

  useEffect(() => {
    setPage(1);
  }, [query, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / STAGES_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedStages = useMemo(() => {
    const start = (safePage - 1) * STAGES_PAGE_SIZE;
    return filtered.slice(start, start + STAGES_PAGE_SIZE);
  }, [filtered, safePage]);

  const renderMetricCell = (
    stageId: string,
    metricKey: string,
    point: StoredMetricPoint | undefined,
    onClick: () => void
  ) => {
    const fmt = formatMetricPoint(point, locale);
    const fb = stageFallbackDeltas.get(stageId)?.[metricKey];
    const deltaVal = fmt.numericDelta !== null ? fmt.numericDelta : fb?.delta ?? null;
    const deltaDisp =
      fmt.numericDelta !== null ? fmt.exactDeltaDisplay : fb?.display ?? '-';

    return (
      <td style={{ cursor: 'pointer' }} onClick={onClick}>
        <div className="tnum" style={{ fontWeight: 600 }}>
          {fmt.exactDisplay}
        </div>
        <div style={{ marginTop: 1 }}>
          <DeltaValue delta={deltaVal} display={deltaDisp} fontSize={11} />
        </div>
      </td>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div
        className="mci-panel"
        style={{
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Search size={14} color="var(--text-muted)" />
          <input
            type="text"
            className="mci-input"
            style={{ width: 260 }}
            placeholder={t(locale, 'pinyinSearchPlaceholder')}
            value={query}
            onFocus={ensurePinyin}
            onChange={(e) => {
              ensurePinyin();
              setQuery(e.target.value);
            }}
            onCompositionUpdate={(e) => setQuery(e.currentTarget.value)}
            onCompositionEnd={(e) => setQuery(e.currentTarget.value)}
          />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <CustomSelect
            align="right"
            value={sortBy}
            options={[
              { value: 'hot', label: t(locale, 'sortHot') },
              { value: 'good', label: t(locale, 'sortGood') },
              { value: 'time', label: t(locale, 'sortTime') },
            ]}
            onChange={(v) => setSortBy(v as 'hot' | 'good' | 'time')}
          />
        </div>
      </div>

      {pendingBookmarks.length > 0 && (
        <section className="mci-panel" style={{ padding: '10px 14px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <button
              type="button"
              onClick={() => setPendingOpen((v) => !v)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
                color: 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '0.9615rem',
              }}
            >
              {pendingOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <Star size={14} color="var(--warning)" fill="var(--warning)" />
              <span>
                {t(locale, 'pendingBookmarksTitle', { count: pendingBookmarks.length })}
              </span>
            </button>
          </div>

          {pendingOpen && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
              {pendingBookmarks.map((item) => (
                <div
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-subtle)',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 3 }}>
                      <span style={{ fontWeight: 600, fontSize: '0.9231rem' }}>{item.stageName}</span>
                      {item.reviewUserName && (
                        <span className="mci-nickname" style={{ fontSize: '0.8462rem', color: 'var(--text-muted)' }}>
                          {item.reviewUserName}
                        </span>
                      )}
                      {item.createdTimeStr && (
                        <span className="tnum" style={{ fontSize: '0.8462rem', color: 'var(--text-muted)' }}>
                          {item.createdTimeStr}
                        </span>
                      )}
                    </div>
                    {item.reviewContent && (
                      <div
                        style={{
                          fontSize: '0.8846rem',
                          color: 'var(--text-secondary)',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {item.reviewContent}
                      </div>
                    )}
                    {item.note && (
                      <div style={{ fontSize: '0.8462rem', color: 'var(--accent)', marginTop: 2 }}>
                        {item.note}
                      </div>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="mci-btn"
                      style={{ padding: '4px 9px', fontSize: '0.8462rem' }}
                      onClick={() => onSelectStage(item.stageId, 'METRIC_STAGE_TYPE_REVIEW_TOTAL')}
                    >
                      <ArrowUpRight size={12} />
                      {t(locale, 'pendingBookmarksOpenStage')}
                    </button>
                    <button
                      type="button"
                      className="mci-btn"
                      style={{ padding: '4px 9px', fontSize: '0.8462rem' }}
                      onClick={() => void handleMarkBookmarkDone(item)}
                    >
                      <CheckCircle2 size={12} />
                      {t(locale, 'pendingBookmarksMarkDone')}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="mci-panel" style={{ padding: 14 }}>
        {filtered.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
            -
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="mci-table">
              <thead>
                <tr>
                  <th>{t(locale, 'colStage')}</th>
                  <th>{t(locale, 'colStageId')}</th>
                  <th>{t(locale, 'colHot')}</th>
                  <th>{t(locale, 'colGoodRate')}</th>
                  <th>{t(locale, 'colAvgTime')}</th>
                  <th>{t(locale, 'colCtr')}</th>
                  <th>{t(locale, 'colReviews')}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {pagedStages.map((st) => {
                  const isVt = transitionStageId === st.stageId;
                  const isPinned = pinnedStageIds?.has(st.stageId) ?? false;
                  return (
                    <tr
                      key={st.stageId}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/mci-stage-id', st.stageId);
                        e.dataTransfer.effectAllowed = 'copy';
                        setStageDragPreview(e, st.stageName);
                      }}
                      style={isVt ? { viewTransitionName: 'mci-vt-frame' } : undefined}
                    >
                      <td
                        style={{ cursor: 'pointer' }}
                        onClick={() => onSelectStage(st.stageId)}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={isVt ? { viewTransitionName: 'mci-vt-cover' } : undefined}>
                            <StageCover
                              coverUrl={st.coverUrl}
                              stageName={st.stageName}
                              width={68}
                              height={38}
                            />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <span
                              style={{
                                fontWeight: 600,
                                display: 'block',
                                ...(isVt ? { viewTransitionName: 'mci-vt-name' } : {}),
                              }}
                            >
                              {st.stageName}
                            </span>
                            {(st.firstOnlineTime || st.latestOnlineTime) && (
                              <span
                                className="tnum"
                                style={{
                                  fontSize: '0.8462rem',
                                  color: 'var(--text-muted)',
                                  display: 'block',
                                  marginTop: 1,
                                }}
                              >
                                {formatUnixTimestamp(
                                  st.firstOnlineTime ?? st.latestOnlineTime,
                                  snapshot.activeAccount?.region
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td
                        className="tnum mci-selectable"
                        title={t(locale, 'copyHint')}
                        style={{
                          color: 'var(--text-muted)',
                          cursor: 'text',
                        }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {st.stageId}
                      </td>
                      {renderMetricCell(
                        st.stageId,
                        'METRIC_STAGE_TYPE_STAGE_HOT_SCORE',
                        st.latestStats.METRIC_STAGE_TYPE_STAGE_HOT_SCORE,
                        () => onSelectStage(st.stageId, 'METRIC_STAGE_TYPE_STAGE_HOT_SCORE')
                      )}
                      {renderMetricCell(
                        st.stageId,
                        'METRIC_STAGE_TYPE_GOOD_RATE',
                        st.latestStats.METRIC_STAGE_TYPE_GOOD_RATE,
                        () => onSelectStage(st.stageId, 'METRIC_STAGE_TYPE_GOOD_RATE')
                      )}
                      {renderMetricCell(
                        st.stageId,
                        'METRIC_STAGE_TYPE_AVG_TIME',
                        st.latestStats.METRIC_STAGE_TYPE_AVG_TIME,
                        () => onSelectStage(st.stageId, 'METRIC_STAGE_TYPE_AVG_TIME')
                      )}
                      {renderMetricCell(
                        st.stageId,
                        'METRIC_STAGE_TYPE_COVER_CLICK_RATE',
                        st.latestStats.METRIC_STAGE_TYPE_COVER_CLICK_RATE,
                        () => onSelectStage(st.stageId, 'METRIC_STAGE_TYPE_COVER_CLICK_RATE')
                      )}
                      {renderMetricCell(
                        st.stageId,
                        'METRIC_STAGE_TYPE_REVIEW_TOTAL',
                        st.latestStats.METRIC_STAGE_TYPE_REVIEW_TOTAL,
                        () => onSelectStage(st.stageId, 'METRIC_STAGE_TYPE_REVIEW_TOTAL')
                      )}
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          {onTogglePinStage && (
                            <button
                              type="button"
                              className="mci-btn"
                              title={isPinned ? t(locale, 'unpinStage') : t(locale, 'pinStage')}
                              style={{
                                padding: '4px 6px',
                                color: isPinned ? 'var(--accent)' : 'var(--text-muted)',
                                borderColor: isPinned ? 'var(--accent-border)' : undefined,
                                background: isPinned ? 'var(--accent-soft)' : undefined,
                              }}
                              onClick={() => onTogglePinStage(st.stageId)}
                            >
                              {isPinned ? <PinOff size={12} /> : <Pin size={12} />}
                            </button>
                          )}
                          <button
                            type="button"
                            className="mci-btn"
                            style={{ padding: '4px 8px', fontSize: '0.8846rem' }}
                            onClick={() => onSelectStage(st.stageId)}
                          >
                            {t(locale, 'btnDetail')} <ArrowUpRight size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid var(--border-subtle)',
              fontSize: '0.9231rem',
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
                style={{ padding: '3px 9px' }}
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft size={13} />
              </button>
              <button
                type="button"
                className="mci-btn"
                style={{ padding: '3px 9px' }}
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                <ChevronRight size={13} />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
