import React, { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Pin, X } from 'lucide-react';
import {
  computeVersionSummary,
  getVersionBandsForDates,
  getVersionTransitionDates,
} from '../../core/gameVersions';
import { t, type ResolvedLocale } from '../../i18n';
import { CalendarDatePicker } from './CalendarDatePicker';
import { CustomSelect } from './CustomSelect';
import { DeltaValue } from './DeltaValue';
import { createAreaGradient, EChart, getChartPalette } from './EChart';

export interface CustomStackedSeriesItem {
  id: string;
  name: string;
  data: number[];
  color?: string;
}

export interface ChartEventMarker {
  date: string;
  label: string;
  detail?: string;
}

interface InteractiveTrendChartProps {
  title: string;
  seriesName: string;
  dates: string[];
  values: Array<number | null>;
  deltas?: Array<number | null>;
  theme: 'light' | 'dark';
  locale: ResolvedLocale;
  height?: number;
  valueSuffix?: string;
  yMin?: number;
  yMax?: number;
  yMinInterval?: number;
  yScale?: boolean;
  showDeltaBars: boolean;
  onToggleDeltaBars?: (next: boolean) => void;
  showVersionBands: boolean;
  onToggleVersionBands?: (next: boolean) => void;
  eventMarkers?: ChartEventMarker[];
  showEventMarkers?: boolean;
  onToggleEventMarkers?: (next: boolean) => void;
  extraHeaderControls?: React.ReactNode;
  customStackedSeries?: CustomStackedSeriesItem[] | null;
  pinnedDate?: string | null;
  onPinnedDateChange?: (date: string | null) => void;
  onHoverDate?: (date: string | null) => void;
  notMerge?: boolean;
}

function fmtNum(v: number | null | undefined, suffix = ''): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '-';
  const str = Number.isInteger(v) ? String(v) : v.toFixed(2);
  return `${str}${suffix}`;
}

export const InteractiveTrendChart: React.FC<InteractiveTrendChartProps> = ({
  title,
  seriesName,
  dates,
  values,
  deltas,
  theme,
  locale,
  height = 320,
  valueSuffix = '',
  yMin,
  yMax,
  yMinInterval,
  yScale = true,
  showDeltaBars,
  onToggleDeltaBars,
  showVersionBands,
  onToggleVersionBands,
  eventMarkers,
  showEventMarkers = false,
  onToggleEventMarkers,
  extraHeaderControls,
  customStackedSeries,
  pinnedDate: controlledPinnedDate,
  onPinnedDateChange,
  onHoverDate,
  notMerge = false,
}) => {
  const [internalPinnedDate, setInternalPinnedDate] = useState<string | null>(null);
  const pinnedDate =
    controlledPinnedDate !== undefined ? controlledPinnedDate : internalPinnedDate;

  const setPinnedDate = (next: string | null) => {
    if (onPinnedDateChange) onPinnedDateChange(next);
    else setInternalPinnedDate(next);
  };

  const [brushRange, setBrushRange] = useState<[string, string] | null>(null);
  const [previewIdxRange, setPreviewIdxRange] = useState<[number, number] | null>(null);
  const [compareMode, setCompareMode] = useState<'date' | 'version'>('date');
  const [compareA, setCompareA] = useState<string>('');
  const [compareB, setCompareB] = useState<string>('');
  const [compareVerA, setCompareVerA] = useState<string>('');
  const [compareVerB, setCompareVerB] = useState<string>('');

  const previewRange = useMemo<[string, string] | null>(() => {
    if (!previewIdxRange) return null;
    const d0 = dates[previewIdxRange[0]];
    const d1 = dates[previewIdxRange[1]];
    return d0 && d1 ? [d0, d1] : null;
  }, [previewIdxRange, dates]);

  const activeRange = previewRange ?? brushRange;

  // Keep compareA / compareB sensible when dates change
  useEffect(() => {
    if (dates.length === 0) return;
    if (!compareB || !dates.includes(compareB)) {
      setCompareB(dates[dates.length - 1]);
    }
    if (!compareA || !dates.includes(compareA)) {
      setCompareA(dates[Math.max(0, dates.length - 8)]);
    }
  }, [dates, compareA, compareB]);

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPinnedDate(null);
        setBrushRange(null);
        setPreviewIdxRange(null);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

  const allVersionBands = useMemo(() => getVersionBandsForDates(dates, locale), [dates, locale]);
  const versionBands = useMemo(
    () => (showVersionBands ? allVersionBands : []),
    [showVersionBands, allVersionBands]
  );

  // Keep compareVerA / compareVerB valid
  useEffect(() => {
    if (allVersionBands.length === 0) return;
    if (!compareVerB || !allVersionBands.some((b) => b.version === compareVerB)) {
      setCompareVerB(allVersionBands[allVersionBands.length - 1].version);
    }
    if (!compareVerA || !allVersionBands.some((b) => b.version === compareVerA)) {
      setCompareVerA(allVersionBands[Math.max(0, allVersionBands.length - 2)].version);
    }
  }, [allVersionBands, compareVerA, compareVerB]);

  const option = useMemo(() => {
    const palette = getChartPalette(theme);
    const isDark = theme === 'dark';

    const markAreaData: unknown[] = [];
    const markLineData: unknown[] = [];

    if (showVersionBands && versionBands.length > 0) {
      versionBands.forEach((band) => {
        markAreaData.push([
          {
            name: band.version,
            xAxis: band.startDate,
            itemStyle: {
              color: createAreaGradient(
                band.colorRgb,
                isDark ? 0.16 : 0.12,
                isDark ? 0.02 : 0.015
              ),
            },
            label: {
              show: band.showLabel,
              position: 'top',
              distance: 6,
              color: isDark ? '#e4e4e7' : '#27272a',
              backgroundColor: `rgba(${band.colorRgb}, ${isDark ? 0.28 : 0.15})`,
              borderColor: `rgba(${band.colorRgb}, ${isDark ? 0.45 : 0.3})`,
              borderWidth: 1,
              borderRadius: 4,
              padding: [2, 6],
              fontSize: 10.5,
              fontWeight: 700,
            },
          },
          { xAxis: band.endCoordDate },
        ]);
      });

      const transitions = getVersionTransitionDates(versionBands);
      for (const td of transitions) {
        markLineData.push({
          xAxis: td,
          lineStyle: {
            color: isDark ? 'rgba(255,255,255,0.22)' : 'rgba(24,24,27,0.18)',
            width: 1,
            type: 'dashed',
          },
          label: { show: false },
        });
      }
    }

    const mappedEventMarkers = new Map<string, ChartEventMarker[]>();
    if (showEventMarkers && eventMarkers && eventMarkers.length > 0 && dates.length > 0) {
      const minD = dates[0];
      const maxD = dates[dates.length - 1];
      const markerColor = isDark ? '#fbbf24' : '#d97706';
      for (const ev of eventMarkers) {
        if (!ev.date || ev.date < minD || ev.date > maxD) continue;
        const targetDate = dates.find((d) => d >= ev.date);
        if (!targetDate) continue;
        const existing = mappedEventMarkers.get(targetDate) ?? [];
        existing.push(ev);
        mappedEventMarkers.set(targetDate, existing);
      }
      for (const [targetDate, list] of mappedEventMarkers.entries()) {
        const label = list.map((item) => item.label).join(' / ');
        markLineData.push({
          xAxis: targetDate,
          lineStyle: {
            color: markerColor,
            width: 1.5,
            type: 'dashed',
          },
          label: {
            show: true,
            position: 'insideEndTop',
            offset: [0, 18],
            formatter: label,
            backgroundColor: isDark ? 'rgba(251,191,36,0.18)' : 'rgba(245,158,11,0.14)',
            borderColor: isDark ? 'rgba(251,191,36,0.45)' : 'rgba(217,119,6,0.35)',
            borderWidth: 1,
            borderRadius: 4,
            padding: [2, 6],
            color: markerColor,
            fontSize: 10.5,
            fontWeight: 600,
          },
        });
      }
    }

    if (activeRange) {
      markAreaData.push([
        {
          xAxis: activeRange[0],
          itemStyle: {
            color: isDark ? 'rgba(78,178,255,0.2)' : 'rgba(56,161,243,0.17)',
            borderColor: palette.accent,
            borderWidth: previewRange ? 1.5 : 1,
            borderType: previewRange ? 'dashed' : 'solid',
          },
        },
        { xAxis: activeRange[1] },
      ]);
    }

    if (customStackedSeries && customStackedSeries.length > 0) {
      const series = customStackedSeries.map((s, idx) => ({
        id: s.id,
        name: s.name,
        type: 'bar',
        stack: 'stacked-composition',
        data: s.data,
        itemStyle: {
          color: s.color ?? palette.seriesPalette[idx % palette.seriesPalette.length],
        },
        ...(idx === 0
          ? {
              markArea: { silent: true, data: markAreaData },
              markLine: { silent: true, symbol: ['none', 'none'], data: markLineData },
            }
          : {}),
      }));

      return {
        grid: {
          left: 58,
          right: 54,
          top: 52,
          bottom: 60,
          containLabel: false,
        },
        tooltip: {
          trigger: 'axis',
          confine: true,
          enterable: true,
          extraCssText: 'max-height:260px;overflow-y:auto;',
          backgroundColor: palette.tooltipBg,
          borderColor: palette.tooltipBorder,
          textStyle: { color: palette.tooltipText, fontSize: 12 },
          formatter: (params: unknown) => {
            const arr = (Array.isArray(params) ? params : [params]) as Array<{
              seriesName?: string;
              value?: number;
              axisValueLabel?: string;
              color?: string;
            }>;
            const esc = (s: string) =>
              s
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
            const total = arr.reduce((sum, item) => sum + (Number(item.value) || 0), 0);
            const sorted = [...arr].sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0));
            const lines = [`<b>${esc(String(arr[0]?.axisValueLabel ?? ''))}</b> · ${total}`];
            for (const item of sorted) {
              const v = Number(item.value) || 0;
              if (v === 0 && sorted.length > 8) continue;
              const pct = total > 0 ? ((v / total) * 100).toFixed(1) : '0.0';
              lines.push(
                `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${esc(String(item.color ?? ''))};margin-right:6px;"></span>${esc(String(item.seriesName ?? ''))}: <b>${v}</b> (${pct}%)`
              );
            }
            return lines.join('<br/>');
          },
        },
        legend: {
          type: 'scroll',
          data: customStackedSeries.map((s) => s.name),
          textStyle: { color: palette.text, fontSize: 11.5 },
          top: 0,
        },
        dataZoom: [
          {
            type: 'inside',
            start: 0,
            end: 100,
            zoomOnMouseWheel: 'alt',
            moveOnMouseWheel: false,
          },
          { type: 'slider', height: 18, bottom: 8 },
        ],
        xAxis: {
          type: 'category',
          data: dates,
          axisLabel: { color: palette.text, fontSize: 11 },
          axisLine: { lineStyle: { color: palette.grid } },
        },
        yAxis: {
          type: 'value',
          min: 0,
          axisLabel: { color: palette.text, fontSize: 11 },
          splitLine: { lineStyle: { color: palette.grid } },
        },
        series,
      };
    }

    const pinnedIdx = pinnedDate ? dates.indexOf(pinnedDate) : -1;
    const pinnedVal = pinnedIdx >= 0 ? values[pinnedIdx] : null;

    if (pinnedIdx >= 0) {
      markLineData.push({
        xAxis: pinnedDate,
        lineStyle: { color: palette.accent, width: 1.5, type: 'dashed' },
        label: {
          show: true,
          formatter: pinnedDate ?? '',
          backgroundColor: palette.accent,
          color: '#fff',
          padding: [2, 6],
          borderRadius: 4,
          fontSize: 10.5,
        },
      });
    }

    const markPointData: unknown[] =
      pinnedIdx >= 0 && pinnedVal !== null && pinnedVal !== undefined
        ? [{ coord: [pinnedDate, pinnedVal] }]
        : [];

    const nonNullCount = values.filter((v) => v !== null).length;
    const seriesData = values.map((v, i) => {
      if (v === null) return null;
      const prevNull = i === 0 || values[i - 1] === null;
      const nextNull = i === values.length - 1 || values[i + 1] === null;
      if (prevNull && nextNull) {
        return {
          value: v,
          symbol: 'circle',
          symbolSize: 8,
          showSymbol: true,
          itemStyle: {
            color: palette.accent,
            borderColor: '#ffffff',
            borderWidth: 2,
          },
        };
      }
      return v;
    });

    const primarySeries: Record<string, unknown> = {
      id: 'universal-primary',
      name: seriesName,
      type: 'line',
      yAxisIndex: 0,
      data: seriesData,
      smooth: 0.2,
      // Show symbols for sparse metrics (1-3 valid points, e.g. Hot Rank) so single points are clearly visible
      showSymbol: nonNullCount <= 3,
      symbol: 'circle',
      symbolSize: 6,
      emphasis: {
        scale: true,
        itemStyle: {
          color: palette.accent,
          borderColor: '#ffffff',
          borderWidth: 2,
        },
      },
      lineStyle: { width: 2.3, color: palette.accent },
      itemStyle: { color: palette.accent },
      areaStyle: { color: createAreaGradient(palette.accentRgb, 0.28) },
      markLine: {
        silent: true,
        symbol: ['none', 'none'],
        data: markLineData,
      },
      markPoint: {
        silent: true,
        symbolSize: 12,
        itemStyle: { color: palette.accent, borderColor: '#fff', borderWidth: 2 },
        data: markPointData,
      },
      markArea: {
        silent: true,
        data: markAreaData,
      },
    };

    const series: unknown[] = [primarySeries];
    if (showDeltaBars && deltas) {
      series.push({
        id: 'universal-delta',
        name: t(locale, 'dailyChange'),
        type: 'bar',
        yAxisIndex: 1,
        data: deltas,
        barMaxWidth: 14,
        itemStyle: {
          color: (params: { value?: number | null }) =>
            (params.value ?? 0) >= 0 ? palette.barPos : palette.barNeg,
          borderRadius: [2, 2, 0, 0],
        },
      });
    }

    return {
      grid: {
        left: 58,
        right: 54,
        top: 52,
        bottom: 60,
        containLabel: false,
      },
      tooltip: {
        trigger: 'axis',
        confine: true,
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.tooltipText, fontSize: 12 },
        formatter:
          mappedEventMarkers.size > 0
            ? (params: unknown) => {
                const arr = (Array.isArray(params) ? params : [params]) as Array<{
                  axisValue?: string;
                  seriesName?: string;
                  value?: number | { value?: number };
                  marker?: string;
                }>;
                const d = String(arr[0]?.axisValue ?? '');
                const esc = (s: string) =>
                  s
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;');
                const lines = [`<b>${esc(d)}</b>`];
                for (const p of arr) {
                  const raw = typeof p.value === 'object' && p.value !== null ? p.value.value : p.value;
                  if (raw === null || raw === undefined) continue;
                  lines.push(`${p.marker ?? ''}${esc(String(p.seriesName ?? ''))}: <b>${raw}</b>`);
                }
                const evs = mappedEventMarkers.get(d);
                if (evs && evs.length > 0) {
                  for (const ev of evs) {
                    lines.push(
                      `<span style="color:#d97706;font-weight:600;">◆ ${esc(ev.label)}</span>`
                    );
                  }
                }
                return lines.join('<br/>');
              }
            : undefined,
      },
      legend: {
        data: showDeltaBars && deltas ? [seriesName, t(locale, 'dailyChange')] : [seriesName],
        textStyle: { color: palette.text, fontSize: 12 },
        top: 0,
      },
      dataZoom: [
        {
          type: 'inside',
          start: 0,
          end: 100,
          zoomOnMouseWheel: 'alt',
          moveOnMouseWheel: false,
        },
        { type: 'slider', height: 18, bottom: 8 },
      ],
      xAxis: {
        type: 'category',
        data: dates,
        axisLabel: { color: palette.text, fontSize: 11 },
        axisLine: { lineStyle: { color: palette.grid } },
      },
      yAxis: [
        {
          type: 'value',
          min: yMin,
          max: yMax,
          minInterval: yMinInterval,
          scale: yScale,
          axisLabel: {
            color: palette.text,
            fontSize: 11,
            formatter: valueSuffix ? `{value}${valueSuffix}` : undefined,
          },
          splitLine: { lineStyle: { color: palette.grid } },
        },
        {
          type: 'value',
          show: Boolean(showDeltaBars && deltas),
          scale: true,
          minInterval: yMinInterval,
          axisLabel: {
            show: Boolean(showDeltaBars && deltas),
            color: palette.text,
            fontSize: 11,
          },
          splitLine: { show: false },
        },
      ],
      series,
    };
  }, [
    theme,
    dates,
    values,
    deltas,
    seriesName,
    showDeltaBars,
    showVersionBands,
    versionBands,
    eventMarkers,
    showEventMarkers,
    activeRange,
    previewRange,
    pinnedDate,
    yMin,
    yMax,
    yMinInterval,
    yScale,
    locale,
    customStackedSeries,
  ]);

  const brushStats = useMemo(() => {
    if (!activeRange) return null;
    const i0 = dates.indexOf(activeRange[0]);
    const i1 = dates.indexOf(activeRange[1]);
    if (i0 < 0 || i1 < 0) return null;
    const slice = values.slice(i0, i1 + 1).filter((v): v is number => v !== null);
    if (slice.length === 0) return null;
    const vStart = slice[0];
    const vEnd = slice[slice.length - 1];
    const net = vEnd - vStart;
    const daysSpan = Math.max(1, i1 - i0);
    return {
      start: activeRange[0],
      end: activeRange[1],
      vStart,
      vEnd,
      net,
      avgPerDay: net / daysSpan,
      min: Math.min(...slice),
      max: Math.max(...slice),
      isPreview: Boolean(previewRange),
    };
  }, [activeRange, previewRange, dates, values]);

  const compareStats = useMemo(() => {
    if (dates.length < 2 || !compareA || !compareB) return null;
    const idxA = dates.indexOf(compareA);
    const idxB = dates.indexOf(compareB);
    if (idxA < 0 || idxB < 0) return null;
    const valA = values[idxA];
    const valB = values[idxB];
    const diff =
      valA !== null && valB !== null ? Number((valB - valA).toFixed(4)) : null;
    const pct =
      diff !== null && valA !== null && valA !== 0
        ? (diff / Math.abs(valA)) * 100
        : null;
    return { valA, valB, diff, pct };
  }, [dates, values, compareA, compareB]);

  const versionCompareStats = useMemo(() => {
    if (allVersionBands.length === 0 || !compareVerA || !compareVerB) return null;
    const spanA = allVersionBands.find((b) => b.version === compareVerA);
    const spanB = allVersionBands.find((b) => b.version === compareVerB);
    if (!spanA || !spanB) return null;
    const sumA = computeVersionSummary(dates, values, spanA);
    const sumB = computeVersionSummary(dates, values, spanB);
    const valA = sumA.endVal;
    const valB = sumB.endVal;
    const diff =
      valA !== null && valB !== null ? Number((valB - valA).toFixed(4)) : null;
    const pct =
      diff !== null && valA !== null && valA !== 0
        ? (diff / Math.abs(valA)) * 100
        : null;
    return { sumA, sumB, valA, valB, diff, pct };
  }, [allVersionBands, compareVerA, compareVerB, dates, values]);

  const isSplitMode = Boolean(customStackedSeries && customStackedSeries.length > 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="mci-chart-frame">
        <div className="mci-chart-frame-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>{title}</span>
            {onToggleDeltaBars && (
              <label
                title={isSplitMode ? t(locale, 'deltaBarsDisabledInSplit') : undefined}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  cursor: isSplitMode ? 'not-allowed' : 'pointer',
                  color: 'var(--text-secondary)',
                  opacity: isSplitMode ? 0.45 : 1,
                }}
              >
                <input
                  type="checkbox"
                  checked={showDeltaBars}
                  disabled={isSplitMode}
                  onChange={(e) => onToggleDeltaBars(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                {t(locale, 'showDeltaBars')}
              </label>
            )}
            {onToggleVersionBands && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={showVersionBands}
                  onChange={(e) => onToggleVersionBands(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                {t(locale, 'showVersionBands')}
              </label>
            )}
            {onToggleEventMarkers && eventMarkers && eventMarkers.length > 0 && (
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer', color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={showEventMarkers}
                  onChange={(e) => onToggleEventMarkers(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                {t(locale, 'showStageUpdates')}
              </label>
            )}
            {extraHeaderControls}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {pinnedDate && (
              <button
                type="button"
                className="mci-btn"
                style={{ padding: '2px 7px', fontSize: 11 }}
                onClick={() => setPinnedDate(null)}
              >
                <Pin size={11} /> {pinnedDate} <X size={11} />
              </button>
            )}
            <span>{t(locale, 'zoomHint')}</span>
          </div>
        </div>

        <div style={{ padding: '8px 6px 4px' }}>
          <EChart
            option={option}
            height={height}
            theme={theme}
            notMerge={notMerge}
            onHoverIndex={(idx) => {
              if (!onHoverDate || pinnedDate) return;
              onHoverDate(idx !== null && dates[idx] ? dates[idx] : null);
            }}
            onClickIndex={(idx) => {
              const d = dates[idx];
              if (!d) return;
              if (pinnedDate === d) {
                setPinnedDate(null);
              } else {
                setPinnedDate(d);
                setCompareA(d);
              }
            }}
            onClickBlank={() => {
              if (pinnedDate) setPinnedDate(null);
              if (brushRange) setBrushRange(null);
            }}
            onBrushPreview={(range) => setPreviewIdxRange(range)}
            onBrushRange={(lo, hi) => {
              setPreviewIdxRange(null);
              if (dates[lo] && dates[hi]) {
                setBrushRange([dates[lo], dates[hi]]);
              }
            }}
          />
        </div>
      </div>

      {/* Live / Committed Brushed Range Summary Strip */}
      {brushStats && (
        <div
          className="mci-panel"
          style={{
            padding: '8px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            background: 'var(--accent-soft)',
            borderColor: 'var(--accent-border)',
            borderStyle: brushStats.isPreview ? 'dashed' : 'solid',
            fontSize: '0.9231rem',
          }}
        >
          <div className="tnum" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 600, color: 'var(--accent)' }}>
              {t(locale, 'rangeSummary')}: {brushStats.start} → {brushStats.end}
            </span>
            <span>
              {fmtNum(brushStats.vStart, valueSuffix)} → {fmtNum(brushStats.vEnd, valueSuffix)}
            </span>
            <DeltaValue
              delta={brushStats.net}
              display={fmtNum(Math.abs(brushStats.net), valueSuffix)}
            />
            <span style={{ color: 'var(--text-secondary)' }}>
              {t(locale, 'rangeAvgLabel')} {brushStats.avgPerDay >= 0 ? '+' : ''}
              {brushStats.avgPerDay.toFixed(2)}
              {valueSuffix} · {t(locale, 'rangeExtremesLabel')} {fmtNum(brushStats.min, valueSuffix)} /{' '}
              {fmtNum(brushStats.max, valueSuffix)}
            </span>
          </div>
          {!brushStats.isPreview && (
            <button
              type="button"
              className="mci-btn"
              style={{ padding: '2px 8px', fontSize: 11 }}
              onClick={() => setBrushRange(null)}
            >
              {t(locale, 'clearSelection')}
            </button>
          )}
        </div>
      )}

      {/* Arbitrary Day-vs-Day & Version-vs-Version Comparison Bar */}
      {dates.length >= 2 && !isSplitMode && (
        <div
          className="mci-panel"
          style={{
            padding: '8px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            fontSize: '0.9231rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <CalendarRange size={14} color="var(--text-muted)" />
            <div className="mci-segmented">
              <button
                type="button"
                className={`mci-seg-btn ${compareMode === 'date' ? 'active' : ''}`}
                style={{ padding: '2px 8px', fontSize: '0.8846rem' }}
                onClick={() => setCompareMode('date')}
              >
                {t(locale, 'compareTitle')}
              </button>
              <button
                type="button"
                className={`mci-seg-btn ${compareMode === 'version' ? 'active' : ''}`}
                style={{ padding: '2px 8px', fontSize: '0.8846rem' }}
                onClick={() => setCompareMode('version')}
              >
                {t(locale, 'compareVersionTitle')}
              </button>
            </div>

            {compareMode === 'date' ? (
              <>
                <CalendarDatePicker
                  value={compareA}
                  availableDates={dates}
                  otherDate={compareB}
                  locale={locale}
                  onChange={setCompareA}
                />
                <span style={{ color: 'var(--text-muted)' }}>vs</span>
                <CalendarDatePicker
                  value={compareB}
                  availableDates={dates}
                  otherDate={compareA}
                  locale={locale}
                  onChange={setCompareB}
                />
              </>
            ) : allVersionBands.length > 0 ? (
              <>
                <CustomSelect
                  compact
                  value={compareVerA}
                  options={allVersionBands.map((b) => ({
                    value: b.version,
                    label: `${b.version} (${b.startDate.slice(5)}~${b.endDate.slice(5)})`,
                  }))}
                  onChange={setCompareVerA}
                />
                <span style={{ color: 'var(--text-muted)' }}>vs</span>
                <CustomSelect
                  compact
                  value={compareVerB}
                  options={allVersionBands.map((b) => ({
                    value: b.version,
                    label: `${b.version} (${b.startDate.slice(5)}~${b.endDate.slice(5)})`,
                  }))}
                  onChange={setCompareVerB}
                />
              </>
            ) : null}
          </div>

          {compareMode === 'date' && compareStats && (
            <div className="tnum" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>
                {fmtNum(compareStats.valA, valueSuffix)} →{' '}
                <b>{fmtNum(compareStats.valB, valueSuffix)}</b>
              </span>
              <DeltaValue
                delta={compareStats.diff}
                display={
                  compareStats.diff !== null
                    ? fmtNum(Math.abs(compareStats.diff), valueSuffix)
                    : '-'
                }
              />
              {compareStats.pct !== null && (
                <span style={{ color: 'var(--text-muted)' }}>
                  ({compareStats.pct >= 0 ? '+' : ''}
                  {compareStats.pct.toFixed(1)}%)
                </span>
              )}
            </div>
          )}

          {compareMode === 'version' && versionCompareStats && (
            <div className="tnum" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.8846rem' }}>
                {t(locale, 'versionAvgLabel')} {fmtNum(versionCompareStats.sumA.avgVal, valueSuffix)} →{' '}
                {fmtNum(versionCompareStats.sumB.avgVal, valueSuffix)}
              </span>
              <span>
                {fmtNum(versionCompareStats.valA, valueSuffix)} →{' '}
                <b>{fmtNum(versionCompareStats.valB, valueSuffix)}</b>
              </span>
              <DeltaValue
                delta={versionCompareStats.diff}
                display={
                  versionCompareStats.diff !== null
                    ? fmtNum(Math.abs(versionCompareStats.diff), valueSuffix)
                    : '-'
                }
              />
              {versionCompareStats.pct !== null && (
                <span style={{ color: 'var(--text-muted)' }}>
                  ({versionCompareStats.pct >= 0 ? '+' : ''}
                  {versionCompareStats.pct.toFixed(1)}%)
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
