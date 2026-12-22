import React, { useMemo, useState } from 'react';
import { Bell } from 'lucide-react';
import { formatMetricPoint } from '../../core/precision';
import type { DashboardSnapshot } from '../../core/types';
import { sendRuntimeMessage } from '../../extension/protocol';
import { getUserMetricLabel, t, type ResolvedLocale } from '../../i18n';
import { DeltaValue } from '../../ui/components/DeltaValue';
import { getChartPalette } from '../../ui/components/EChart';
import {
  InteractiveTrendChart,
  type CustomStackedSeriesItem,
} from '../../ui/components/InteractiveTrendChart';
import { StageCover } from '../../ui/components/StageCover';
import { SubscriberHelpTrigger } from '../../ui/components/SubscriberHelpTrigger';
import { TrustBadge } from '../../ui/components/TrustBadge';

interface OverviewPageProps {
  snapshot: DashboardSnapshot;
  rangeDays: number | 'all';
  theme: 'light' | 'dark';
  locale: ResolvedLocale;
  onNavigate: (route: string, stageIdForTransition?: string) => void;
  onRefresh: () => Promise<void>;
  onAddAnchor: (
    date: string,
    absoluteCount: number,
    note?: string,
    source?: 'manual' | 'probe'
  ) => Promise<void>;
  onDeleteAnchor: (anchorId: string) => Promise<void>;
}

const ALL_METRICS = [
  'METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL',
  'METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE',
  'METRIC_USER_TYPE_STAGE_TOTAL_HOT_RANK',
  'METRIC_USER_TYPE_PLAY_SCALE_CUMULATIVE',
  'METRIC_USER_TYPE_STAGE_TOTAL',
] as const;

const SECONDARY_METRICS = [
  'METRIC_USER_TYPE_STAGE_TOTAL_HOT_RANK',
  'METRIC_USER_TYPE_PLAY_SCALE_CUMULATIVE',
  'METRIC_USER_TYPE_STAGE_TOTAL',
] as const;

export const OverviewPage: React.FC<OverviewPageProps> = ({
  snapshot,
  rangeDays,
  theme,
  locale,
  onNavigate,
  onRefresh,
  onAddAnchor,
  onDeleteAnchor,
}) => {
  const [selectedMetric, setSelectedMetric] = useState<string>(ALL_METRICS[0]);
  const [splitByStage, setSplitByStage] = useState(false);
  const [expandAllSplitStages, setExpandAllSplitStages] = useState(false);

  const focusMode = snapshot.settings.focusMode ?? 'unique_only';
  const showDeltaBars = snapshot.settings.showDailyDeltaBars ?? false;
  const showVersionBands = snapshot.settings.showVersionBands ?? false;

  const toggleSetting = async (patch: Partial<DashboardSnapshot['settings']>) => {
    await sendRuntimeMessage({ type: 'SET_SETTINGS', patch });
    await onRefresh();
  };

  const filteredDays = useMemo(() => {
    if (rangeDays === 'all') return snapshot.dailyUser;
    return snapshot.dailyUser.slice(-rangeDays);
  }, [snapshot.dailyUser, rangeDays]);

  const latestDay = snapshot.dailyUser[snapshot.dailyUser.length - 1] ?? null;
  const stitched = snapshot.stitchedSubscribers;
  const canSplitByStage =
    selectedMetric === 'METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL' &&
    snapshot.stages.length > 0;

  const tickerItems = useMemo(() => {
    const items: Array<{ label: string; delta: number; display: string; route: string }> = [];
    if (stitched?.latestDelta !== null && stitched?.latestDelta !== undefined && stitched.latestDelta !== 0) {
      items.push({
        label: t(locale, 'subscriberTitle'),
        delta: stitched.latestDelta,
        display: String(Math.abs(stitched.latestDelta)),
        route: '#/subscribers',
      });
    }
    for (const k of ['METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL', 'METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE']) {
      const fmt = formatMetricPoint(latestDay?.metrics[k], locale);
      if (!fmt.isInvalid && fmt.numericDelta !== null && fmt.numericDelta !== 0) {
        items.push({
          label: getUserMetricLabel(k, locale),
          delta: fmt.numericDelta,
          display: fmt.exactDeltaDisplay,
          route: '#/overview',
        });
      }
    }
    return items;
  }, [stitched, latestDay, locale]);

  const dates = useMemo(() => filteredDays.map((d) => d.date), [filteredDays]);
  const values = useMemo(
    () =>
      filteredDays.map((d) => {
        const fmt = formatMetricPoint(d.metrics[selectedMetric], locale);
        return fmt.isInvalid ? null : fmt.numericValue;
      }),
    [filteredDays, selectedMetric, locale]
  );
  const deltas = useMemo(
    () =>
      filteredDays.map((d) => {
        const fmt = formatMetricPoint(d.metrics[selectedMetric], locale);
        return fmt.isInvalid ? null : fmt.numericDelta;
      }),
    [filteredDays, selectedMetric, locale]
  );

  const customStackedSeries = useMemo<CustomStackedSeriesItem[] | null>(() => {
    if (!splitByStage || !canSplitByStage) return null;
    const palette = getChartPalette(theme);
    const stageDailyIndex = new Map<string, number>();
    const stageTotals = new Map<string, number>();

    for (const ds of snapshot.dailyStage) {
      const val = formatMetricPoint(ds.metrics.METRIC_STAGE_TYPE_STAGE_HOT_SCORE, locale).numericValue;
      if (val !== null) {
        stageDailyIndex.set(`${ds.stageId}:${ds.date}`, val);
        if (dates.includes(ds.date)) {
          stageTotals.set(ds.stageId, (stageTotals.get(ds.stageId) ?? 0) + val);
        }
      }
    }

    const sortedStages = [...snapshot.stages].sort(
      (a, b) => (stageTotals.get(b.stageId) ?? 0) - (stageTotals.get(a.stageId) ?? 0)
    );

    const limit = expandAllSplitStages || sortedStages.length <= 6 ? sortedStages.length : 6;
    const topStages = sortedStages.slice(0, limit);
    const restStages = sortedStages.slice(limit);

    const series: CustomStackedSeriesItem[] = topStages.map((st, idx) => ({
      id: `stage-split-${st.stageId}`,
      name: st.stageName,
      data: dates.map((d) => stageDailyIndex.get(`${st.stageId}:${d}`) ?? 0),
      color: palette.seriesPalette[idx % palette.seriesPalette.length],
    }));

    if (restStages.length > 0) {
      series.push({
        id: 'stage-split-others',
        name: t(locale, 'otherStagesGroup', { count: restStages.length }),
        data: dates.map((d) =>
          restStages.reduce(
            (sum, st) => sum + (stageDailyIndex.get(`${st.stageId}:${d}`) ?? 0),
            0
          )
        ),
        color: '#94a3b8',
      });
    }

    return series;
  }, [
    splitByStage,
    canSplitByStage,
    theme,
    snapshot.dailyStage,
    snapshot.stages,
    dates,
    expandAllSplitStages,
    locale,
  ]);

  const isStageCount = selectedMetric === 'METRIC_USER_TYPE_STAGE_TOTAL';
  const isPlayIndex = selectedMetric === 'METRIC_USER_TYPE_PLAY_SCALE_CUMULATIVE';
  const isRank = selectedMetric === 'METRIC_USER_TYPE_STAGE_TOTAL_HOT_RANK';
  const isPercentMetric =
    selectedMetric === 'METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE' ||
    selectedMetric === 'METRIC_USER_TYPE_STAGE_TOTAL_HOT_RANK';

  const hotFmt = formatMetricPoint(latestDay?.metrics.METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL, locale);
  const rateFmt = formatMetricPoint(latestDay?.metrics.METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE, locale);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Narrow Top Notification Ticker Bar */}
      {tickerItems.length > 0 && (
        <div
          className="mci-panel"
          style={{
            padding: '7px 12px',
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            flexWrap: 'wrap',
            fontSize: '0.9231rem',
            background: 'var(--bg-subtle)',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 600, color: 'var(--text-secondary)' }}>
            <Bell size={13} color="var(--accent)" />
            {t(locale, 'tickerLatestChanges')}:
          </span>
          {tickerItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.route)}
              style={{
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: 0,
                color: 'var(--text-primary)',
                fontSize: '0.9231rem',
              }}
            >
              <span>{item.label}</span>
              <DeltaValue delta={item.delta} display={item.display} fontSize={12} />
            </button>
          ))}
        </div>
      )}

      {/* Minimal Focus Mode vs Full Mode Hero Cards */}
      {focusMode === 'unique_only' ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: 12,
          }}
        >
          <div
            className="mci-panel-interactive"
            style={{ padding: '14px 16px', cursor: 'pointer' }}
            onClick={() => onNavigate('#/subscribers')}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span style={{ fontSize: '0.9231rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                {t(locale, 'subscriberTitle')}
              </span>
              {stitched && <TrustBadge level={stitched.overallTrust} locale={locale} />}
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 4 }}>
              <span className="tnum" style={{ fontSize: '2rem', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.05 }}>
                {stitched
                  ? stitched.latestAbsoluteCount !== null
                    ? `${stitched.latestAbsoluteCount}`
                    : stitched.total30DaySpan !== null
                    ? `+${stitched.total30DaySpan}`
                    : '-'
                  : '-'}
              </span>
              <SubscriberHelpTrigger
                locale={locale}
                stitched={stitched}
                anchors={snapshot.anchors}
                onAddAnchor={onAddAnchor}
                onDeleteAnchor={onDeleteAnchor}
                size={15}
              />
            </div>
            <div style={{ marginTop: 4 }}>
              <DeltaValue
                delta={stitched?.latestDelta}
                prefix={t(locale, 'subscriberDailyDelta')}
                fontSize={12}
              />
            </div>
          </div>

          <div
            className="mci-panel-interactive"
            style={{ padding: '14px 16px', cursor: 'pointer' }}
            onClick={() => onNavigate('#/archive')}
          >
            <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)', fontWeight: 500, marginBottom: 6 }}>
              {t(locale, 'navArchive')}
            </div>
            <div className="tnum" style={{ fontSize: '2rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
              {t(locale, 'archivedDays', { count: snapshot.dailyUser.length })}
            </div>
            <div className="tnum" style={{ fontSize: '0.9231rem', color: 'var(--text-secondary)', marginTop: 4 }}>
              {getUserMetricLabel('METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE', locale)}: {rateFmt.exactDisplay} ·{' '}
              {t(locale, 'navStages')} {snapshot.stages.length}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 12,
            }}
          >
            <div
              className="mci-panel-interactive"
              style={{ padding: '14px 16px', cursor: 'pointer' }}
              onClick={() => onNavigate('#/subscribers')}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span style={{ fontSize: '0.9231rem', color: 'var(--text-muted)', fontWeight: 500 }}>
                  {t(locale, 'subscriberTitle')}
                </span>
                {stitched && <TrustBadge level={stitched.overallTrust} locale={locale} />}
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 4 }}>
                <span className="tnum" style={{ fontSize: '1.8462rem', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.08 }}>
                  {stitched
                    ? stitched.latestAbsoluteCount !== null
                      ? `${stitched.latestAbsoluteCount}`
                      : stitched.total30DaySpan !== null
                      ? `+${stitched.total30DaySpan}`
                      : '-'
                    : '-'}
                </span>
                <SubscriberHelpTrigger
                  locale={locale}
                  stitched={stitched}
                  anchors={snapshot.anchors}
                  onAddAnchor={onAddAnchor}
                  onDeleteAnchor={onDeleteAnchor}
                  size={15}
                />
              </div>
              <div style={{ marginTop: 4 }}>
                <DeltaValue
                  delta={stitched?.latestDelta}
                  prefix={t(locale, 'subscriberDailyDelta')}
                  fontSize={12}
                />
              </div>
            </div>

            <div
              className={`mci-metric-card ${
                selectedMetric === 'METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL' ? 'active' : ''
              }`}
              style={{ padding: '14px 16px', cursor: 'pointer' }}
              onClick={() => setSelectedMetric('METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL')}
            >
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)', fontWeight: 500, marginBottom: 6 }}>
                {getUserMetricLabel('METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL', locale)}
              </div>
              <div className="tnum" style={{ fontSize: '1.8462rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
                {hotFmt.exactDisplay}
              </div>
              <div style={{ marginTop: 4 }}>
                <DeltaValue
                  delta={hotFmt.numericDelta}
                  display={hotFmt.exactDeltaDisplay}
                  prefix={t(locale, 'subscriberDailyDelta')}
                  fontSize={12}
                />
              </div>
            </div>

            <div
              className={`mci-metric-card ${
                selectedMetric === 'METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE' ? 'active' : ''
              }`}
              style={{ padding: '14px 16px', cursor: 'pointer' }}
              onClick={() => setSelectedMetric('METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE')}
            >
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)', fontWeight: 500, marginBottom: 6 }}>
                {getUserMetricLabel('METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE', locale)}
              </div>
              <div className="tnum" style={{ fontSize: '1.8462rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
                {rateFmt.exactDisplay}
              </div>
              <div style={{ marginTop: 4 }}>
                <DeltaValue
                  delta={rateFmt.numericDelta}
                  display={rateFmt.exactDeltaDisplay}
                  prefix={t(locale, 'subscriberDailyDelta')}
                  fontSize={12}
                />
              </div>
            </div>
          </div>

          <div
            className="mci-panel"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              overflow: 'hidden',
            }}
          >
            {SECONDARY_METRICS.map((key, idx) => {
              const fmt = formatMetricPoint(latestDay?.metrics[key], locale);
              const active = selectedMetric === key;
              const isMaxPlay =
                key === 'METRIC_USER_TYPE_PLAY_SCALE_CUMULATIVE' &&
                fmt.numericValue !== null &&
                fmt.numericValue >= 100;
              const playIntStr =
                key === 'METRIC_USER_TYPE_PLAY_SCALE_CUMULATIVE' && fmt.numericValue !== null
                  ? String(Math.round(fmt.numericValue))
                  : fmt.exactDisplay;
              const displayStr =
                key === 'METRIC_USER_TYPE_STAGE_TOTAL_HOT_RANK' && !fmt.isInvalid
                  ? `${t(locale, 'topRankPrefix')} ${fmt.exactDisplay}`
                  : key === 'METRIC_USER_TYPE_PLAY_SCALE_CUMULATIVE' && !fmt.isInvalid
                  ? `${playIntStr} / 100`
                  : fmt.exactDisplay;

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedMetric(key)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    padding: '10px 14px',
                    border: 'none',
                    borderLeft: idx > 0 ? '1px solid var(--border-subtle)' : 'none',
                    background: active ? 'var(--accent-soft)' : 'transparent',
                    color: 'var(--text-primary)',
                    cursor: 'pointer',
                    textAlign: 'left',
                    transition: 'background 0.2s cubic-bezier(0.22, 1, 0.36, 1), color 0.2s ease',
                  }}
                >
                  <span
                    style={{
                      fontSize: '0.9231rem',
                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                      fontWeight: 500,
                    }}
                  >
                    {getUserMetricLabel(key, locale)}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span className="tnum" style={{ fontSize: '1.0385rem', fontWeight: 700 }}>
                      {displayStr}
                    </span>
                    {isMaxPlay && (
                      <span className="mci-pill-badge mci-pill-exact">{t(locale, 'maxedTag')}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {/* Universal Interactive Chart */}
      <section className="mci-panel" style={{ padding: 16 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: '1.1154rem', fontWeight: 700 }}>
              {getUserMetricLabel(selectedMetric, locale)} · {t(locale, 'historicalTrendTitle')}
            </h2>
            <div style={{ fontSize: '0.8846rem', color: 'var(--text-muted)', marginTop: 2 }}>
              {t(locale, 'historicalTrendHint')}
            </div>
          </div>
          <div className="mci-segmented">
            {ALL_METRICS.map((k) => (
              <button
                key={k}
                type="button"
                className={`mci-seg-btn ${selectedMetric === k ? 'active' : ''}`}
                onClick={() => setSelectedMetric(k)}
              >
                {getUserMetricLabel(k, locale)}
              </button>
            ))}
          </div>
        </div>

        <InteractiveTrendChart
          title={getUserMetricLabel(selectedMetric, locale)}
          seriesName={getUserMetricLabel(selectedMetric, locale)}
          dates={dates}
          values={values}
          deltas={deltas}
          theme={theme}
          locale={locale}
          height={330}
          valueSuffix={isPercentMetric ? '%' : ''}
          yMin={isStageCount || isPlayIndex || isRank ? 0 : undefined}
          yMax={isPlayIndex ? 100 : undefined}
          yMinInterval={isStageCount ? 1 : undefined}
          yScale={!isStageCount && !isPlayIndex && !isRank}
          showDeltaBars={showDeltaBars}
          onToggleDeltaBars={(v) => void toggleSetting({ showDailyDeltaBars: v })}
          showVersionBands={showVersionBands}
          onToggleVersionBands={(v) => void toggleSetting({ showVersionBands: v })}
          customStackedSeries={customStackedSeries}
          notMerge={splitByStage}
          extraHeaderControls={
            canSplitByStage ? (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', color: 'var(--text-secondary)' }}>
                  <input
                    type="checkbox"
                    checked={splitByStage}
                    onChange={(e) => setSplitByStage(e.target.checked)}
                    style={{ accentColor: 'var(--accent)' }}
                  />
                  {t(locale, 'splitByStage')}
                </label>
                {splitByStage && snapshot.stages.length > 6 && (
                  <button
                    type="button"
                    className="mci-btn"
                    style={{ padding: '1px 7px', fontSize: '0.8462rem' }}
                    onClick={() => setExpandAllSplitStages((v) => !v)}
                  >
                    {expandAllSplitStages
                      ? t(locale, 'collapseTopStages')
                      : t(locale, 'expandAllStages')}
                  </button>
                )}
              </span>
            ) : null
          }
        />
      </section>

      {/* Stage Snapshot Comparison */}
      <section className="mci-panel" style={{ padding: 16 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 10,
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1.1154rem', fontWeight: 700 }}>
            {t(locale, 'stageOverviewTitle')} ({snapshot.stages.length})
          </h3>
          <button
            type="button"
            className="mci-btn"
            onClick={() => onNavigate('#/stages')}
          >
            {t(locale, 'enterStagesDetail')}
          </button>
        </div>
        {snapshot.stages.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', padding: '14px 0' }}>-</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="mci-table">
              <thead>
                <tr>
                  <th>{t(locale, 'colStage')}</th>
                  <th>{t(locale, 'colHot')}</th>
                  <th>{t(locale, 'colGoodRate')}</th>
                  <th>{t(locale, 'colCtr')}</th>
                  <th>{t(locale, 'colAvgTime')}</th>
                  <th>{t(locale, 'colReviews')}</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.stages.map((st) => {
                  const hot = formatMetricPoint(st.latestStats.METRIC_STAGE_TYPE_STAGE_HOT_SCORE, locale);
                  const good = formatMetricPoint(st.latestStats.METRIC_STAGE_TYPE_GOOD_RATE, locale);
                  const ctr = formatMetricPoint(st.latestStats.METRIC_STAGE_TYPE_COVER_CLICK_RATE, locale);
                  const avgTime = formatMetricPoint(st.latestStats.METRIC_STAGE_TYPE_AVG_TIME, locale);
                  const rev = formatMetricPoint(st.latestStats.METRIC_STAGE_TYPE_REVIEW_TOTAL, locale);
                  const jump = (metric?: string) =>
                    onNavigate(
                      metric
                        ? `#/stages/${encodeURIComponent(st.stageId)}?metric=${encodeURIComponent(metric)}`
                        : `#/stages/${encodeURIComponent(st.stageId)}`,
                      st.stageId
                    );

                  return (
                    <tr
                      key={st.stageId}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/mci-stage-id', st.stageId);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                    >
                      <td style={{ cursor: 'pointer' }} onClick={() => jump()}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <StageCover coverUrl={st.coverUrl} stageName={st.stageName} width={60} height={34} />
                          <span style={{ fontWeight: 600 }}>{st.stageName}</span>
                        </div>
                      </td>
                      <td className="tnum" style={{ cursor: 'pointer' }} onClick={() => jump('METRIC_STAGE_TYPE_STAGE_HOT_SCORE')}>
                        {hot.exactDisplay}
                      </td>
                      <td className="tnum" style={{ cursor: 'pointer' }} onClick={() => jump('METRIC_STAGE_TYPE_GOOD_RATE')}>
                        {good.exactDisplay}
                      </td>
                      <td className="tnum" style={{ cursor: 'pointer' }} onClick={() => jump('METRIC_STAGE_TYPE_COVER_CLICK_RATE')}>
                        {ctr.exactDisplay}
                      </td>
                      <td className="tnum" style={{ cursor: 'pointer' }} onClick={() => jump('METRIC_STAGE_TYPE_AVG_TIME')}>
                        {avgTime.exactDisplay}
                      </td>
                      <td className="tnum" style={{ cursor: 'pointer' }} onClick={() => jump('METRIC_STAGE_TYPE_REVIEW_TOTAL')}>
                        {rev.exactDisplay}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
