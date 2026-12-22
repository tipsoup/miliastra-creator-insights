import type { MetricStatItem, MetricValueType, StoredMetricPoint } from './types';

export interface FormattedMetric {
  display: string;
  exactDisplay: string;
  deltaDisplay: string;
  exactDeltaDisplay: string;
  numericValue: number | null;
  numericDelta: number | null;
  unit: string;
  isInvalid: boolean;
}

export const KNOWN_USER_METRICS = new Set<string>([
  'METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL',
  'METRIC_USER_TYPE_STAGE_TOTAL_HOT_RANK',
  'METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE',
  'METRIC_USER_TYPE_PLAY_SCALE_CUMULATIVE',
  'METRIC_USER_TYPE_STAGE_TOTAL',
]);

export const USER_METRIC_LABELS: Record<string, string> = {
  METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL: '奇域总热度',
  METRIC_USER_TYPE_STAGE_TOTAL_HOT_RANK: '热度排名',
  METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE: '平均推荐率',
  METRIC_USER_TYPE_PLAY_SCALE_CUMULATIVE: '游玩指数',
  METRIC_USER_TYPE_STAGE_TOTAL: '奇域总数',
};

export const STAGE_METRIC_LABELS: Record<string, string> = {
  METRIC_STAGE_TYPE_STAGE_HOT_SCORE: '奇域热度',
  METRIC_STAGE_TYPE_AVG_TIME: '平均游玩时长',
  METRIC_STAGE_TYPE_GOOD_RATE: '推荐率',
  METRIC_STAGE_TYPE_REVIEW_TOTAL: '评论数',
  METRIC_STAGE_TYPE_COVER_CLICK_RATE: '封面点击率',
  METRIC_STAGE_TYPE_ACTIVE_SCORE: '周活跃指数',
  METRIC_STAGE_TYPE_LAST_VERSION_ACTIVE_SCORE: '版本活跃指数',
};

export function parseSafeNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function toStoredMetricPoint(item: MetricStatItem): StoredMetricPoint {
  return {
    rawCur: item.cur_invalid ? null : parseSafeNumber(item.cur),
    rawDelta: item.delta_invalid ? null : parseSafeNumber(item.delta),
    curInvalid: Boolean(item.cur_invalid),
    deltaInvalid: Boolean(item.delta_invalid),
    valueType: item.value_type,
  };
}

export function scaleMetricValue(raw: number | null, valueType: MetricValueType): number | null {
  if (raw === null || !Number.isFinite(raw)) return null;
  switch (valueType) {
    case 'METRIC_VALUE_TYPE_PER_TEN_THOUSAND':
    case 'METRIC_VALUE_TYPE_SCORE':
      return raw / 100;
    case 'METRIC_VALUE_TYPE_SECOND':
    case 'METRIC_VALUE_TYPE_NORMAL':
    default:
      return raw;
  }
}

export function getRegionTimezoneOffset(region = 'cn_gf01'): {
  offsetHours: number;
  label: string;
} {
  if (region === 'os_usa') return { offsetHours: -5, label: 'UTC-5' };
  if (region === 'os_euro') return { offsetHours: 1, label: 'UTC+1' };
  return { offsetHours: 8, label: 'UTC+8' };
}

export function formatUnixTimestamp(
  tsSec: number | undefined | null,
  region = 'cn_gf01',
  includeSeconds = false
): string {
  if (tsSec === undefined || tsSec === null || !Number.isFinite(tsSec) || tsSec <= 0) {
    return '';
  }
  const { offsetHours, label } = getRegionTimezoneOffset(region);
  const d = new Date((tsSec + offsetHours * 3600) * 1000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  const timePart = includeSeconds ? `${hh}:${mi}:${ss}` : `${hh}:${mi}`;
  return `${yyyy}-${mm}-${dd} ${timePart} (${label})`;
}

export function formatDurationSeconds(seconds: number, locale = 'zh-CN'): string {
  const rounded = Math.max(0, Math.round(seconds));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  const isZh = locale === 'zh-CN' || locale === 'zh-TW';
  if (isZh) {
    return mins === 0 ? `${secs}秒` : `${mins}分${secs}秒`;
  }
  return mins === 0 ? `${secs}s` : `${mins}m ${secs}s`;
}

export function formatSignedDelta(value: number, decimals: number, suffix = ''): string {
  const sign = value > 0 ? '+' : '';
  const fixed = decimals > 0 ? value.toFixed(decimals) : String(Math.round(value));
  return `${sign}${fixed}${suffix}`;
}

export function formatMetricPoint(
  point: StoredMetricPoint | undefined | null,
  locale = 'zh-CN'
): FormattedMetric {
  if (!point || point.curInvalid || point.rawCur === null) {
    return {
      display: '-',
      exactDisplay: '-',
      deltaDisplay: '-',
      exactDeltaDisplay: '-',
      numericValue: null,
      numericDelta: null,
      unit: '',
      isInvalid: true,
    };
  }

  const val = scaleMetricValue(point.rawCur, point.valueType);
  const delta = point.deltaInvalid ? null : scaleMetricValue(point.rawDelta, point.valueType);

  switch (point.valueType) {
    case 'METRIC_VALUE_TYPE_PER_TEN_THOUSAND': {
      const exactVal = val !== null ? `${val.toFixed(2)}%` : '-';
      const uiVal = val !== null ? `${val.toFixed(1)}%` : '-';
      const exactDelta = delta !== null ? formatSignedDelta(delta, 2, '%') : '-';
      const uiDelta = delta !== null ? formatSignedDelta(delta, 1, '%') : '-';
      return {
        display: uiVal,
        exactDisplay: exactVal,
        deltaDisplay: uiDelta,
        exactDeltaDisplay: exactDelta,
        numericValue: val,
        numericDelta: delta,
        unit: '%',
        isInvalid: false,
      };
    }
    case 'METRIC_VALUE_TYPE_SCORE': {
      const exactVal = val !== null ? val.toFixed(2) : '-';
      const uiVal = val !== null ? String(Math.round(val)) : '-';
      const exactDelta = delta !== null ? formatSignedDelta(delta, 2) : '-';
      const uiDelta = delta !== null ? formatSignedDelta(delta, 1) : '-';
      return {
        display: uiVal,
        exactDisplay: exactVal,
        deltaDisplay: uiDelta,
        exactDeltaDisplay: exactDelta,
        numericValue: val,
        numericDelta: delta,
        unit: '',
        isInvalid: false,
      };
    }
    case 'METRIC_VALUE_TYPE_SECOND': {
      const exactVal = val !== null ? `${Math.round(val)}s (${formatDurationSeconds(val, locale)})` : '-';
      const uiVal = val !== null ? formatDurationSeconds(val, locale) : '-';
      const exactDelta = delta !== null ? formatSignedDelta(delta, 0, 's') : '-';
      return {
        display: uiVal,
        exactDisplay: exactVal,
        deltaDisplay: exactDelta,
        exactDeltaDisplay: exactDelta,
        numericValue: val,
        numericDelta: delta,
        unit: 's',
        isInvalid: false,
      };
    }
    case 'METRIC_VALUE_TYPE_NORMAL':
    default: {
      const exactVal = val !== null ? (Number.isInteger(val) ? String(val) : val.toFixed(2)) : '-';
      const exactDelta =
        delta !== null
          ? formatSignedDelta(delta, Number.isInteger(delta) ? 0 : 2)
          : '-';
      return {
        display: exactVal,
        exactDisplay: exactVal,
        deltaDisplay: exactDelta,
        exactDeltaDisplay: exactDelta,
        numericValue: val,
        numericDelta: delta,
        unit: '',
        isInvalid: false,
      };
    }
  }
}
