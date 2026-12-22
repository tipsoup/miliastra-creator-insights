export interface GameVersionSpan {
  version: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  endCoordDate: string;
  startIdx: number;
  endIdx: number;
  spanRatio: number;
  showLabel: boolean;
  colorRgb: string;
  estimated?: boolean;
}

export interface VersionPeriodSummary {
  version: string;
  startDate: string;
  endDate: string;
  dayCount: number;
  startVal: number | null;
  endVal: number | null;
  avgVal: number | null;
  netChange: number | null;
  estimated?: boolean;
}

const BAND_COLORS_RGB = [
  '56, 161, 243',
  '16, 185, 129',
  '139, 92, 246',
  '245, 158, 11',
  '236, 72, 153',
  '6, 182, 212',
];

interface VersionEntry {
  zhLabel: string;
  globalLabel: string;
  startDate: string;
  colorRgb: string;
  estimated?: boolean;
  nextNumericSeed?: string;
}

/**
 * Official Genshin Impact release dates & official Luna / Song of the Welkin Moon chapter titles:
 * Miliastra Wonderland (千星奇域) officially launched in 月之二 / Luna II (2025-10-22).
 * Beyond v7.3, preventative 42-day cycles extrapolate through v7.8 -> v8.0 -> v8.1...
 */
const VERIFIED_VERSIONS: VersionEntry[] = [
  { zhLabel: '月之一', globalLabel: 'Luna I', startDate: '2025-09-10', colorRgb: '56, 161, 243' },
  { zhLabel: '月之二', globalLabel: 'Luna II', startDate: '2025-10-22', colorRgb: '16, 185, 129' },
  { zhLabel: '月之三', globalLabel: 'Luna III', startDate: '2025-12-03', colorRgb: '139, 92, 246' },
  { zhLabel: '月之四', globalLabel: 'Luna IV', startDate: '2026-01-14', colorRgb: '245, 158, 11' },
  { zhLabel: '月之五', globalLabel: 'Luna V', startDate: '2026-02-25', colorRgb: '236, 72, 153' },
  { zhLabel: '月之六', globalLabel: 'Luna VI', startDate: '2026-04-08', colorRgb: '6, 182, 212' },
  { zhLabel: '月之七', globalLabel: 'Luna VII', startDate: '2026-05-20', colorRgb: '56, 161, 243' },
  { zhLabel: '月之八', globalLabel: 'Luna VIII', startDate: '2026-07-01', colorRgb: '16, 185, 129' },
  { zhLabel: 'v7.0', globalLabel: 'v7.0', startDate: '2026-08-12', colorRgb: '139, 92, 246' },
  { zhLabel: 'v7.1', globalLabel: 'v7.1', startDate: '2026-09-23', colorRgb: '245, 158, 11' },
  { zhLabel: 'v7.2', globalLabel: 'v7.2', startDate: '2026-11-04', colorRgb: '56, 161, 243' },
  { zhLabel: 'v7.3', globalLabel: 'v7.3', startDate: '2026-12-16', colorRgb: '16, 185, 129' },
];

function addDaysUtc(dateStr: string, days: number): string {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(ms)) return dateStr;
  return new Date(ms + days * 86400000).toISOString().slice(0, 10);
}

export function nextVersionCode(curVersion: string): string {
  const m = /^v(\d+)\.(\d+)$/.exec(curVersion);
  if (!m) return curVersion;
  let major = Number(m[1]);
  let minor = Number(m[2]) + 1;
  if (minor > 8) {
    major += 1;
    minor = 0;
  }
  return `v${major}.${minor}`;
}

function buildVersionCatalogThrough(maxDate: string): VersionEntry[] {
  const catalog = [...VERIFIED_VERSIONS];
  let idx = catalog.length;
  while (catalog[catalog.length - 1].startDate <= maxDate && idx < 60) {
    const prev = catalog[catalog.length - 1];
    const nextCode = nextVersionCode(prev.nextNumericSeed ?? prev.globalLabel);
    catalog.push({
      zhLabel: nextCode,
      globalLabel: nextCode,
      startDate: addDaysUtc(prev.startDate, 42),
      colorRgb: BAND_COLORS_RGB[idx % BAND_COLORS_RGB.length],
      estimated: true,
      nextNumericSeed: nextCode,
    });
    idx += 1;
  }
  return catalog;
}

export function getVersionBandsForDates(
  dates: string[],
  locale = 'zh-CN'
): GameVersionSpan[] {
  if (dates.length === 0) return [];
  const minDate = dates[0];
  const maxDate = dates[dates.length - 1];
  const catalog = buildVersionCatalogThrough(maxDate);
  const isZh = locale === 'zh-CN' || locale === 'zh-TW';
  const spans: GameVersionSpan[] = [];

  for (let i = 0; i < catalog.length; i += 1) {
    const cur = catalog[i];
    const nextStart = catalog[i + 1]?.startDate ?? addDaysUtc(cur.startDate, 42);
    const endDate = addDaysUtc(nextStart, -1);

    if (endDate < minDate || cur.startDate > maxDate) continue;

    const startIdx = dates.findIndex((d) => d >= cur.startDate);
    if (startIdx < 0) continue;

    let endIdx = -1;
    for (let j = dates.length - 1; j >= 0; j -= 1) {
      if (dates[j] <= endDate) {
        endIdx = j;
        break;
      }
    }
    if (endIdx < startIdx) continue;

    const clampedStart = dates[startIdx];
    const clampedEnd = dates[endIdx];
    const daySpan = endIdx - startIdx + 1;
    const spanRatio = daySpan / Math.max(1, dates.length);
    const baseName = isZh ? cur.zhLabel : cur.globalLabel;

    spans.push({
      version: cur.estimated ? `${baseName}*` : baseName,
      startDate: clampedStart,
      endDate: clampedEnd,
      endCoordDate: clampedEnd,
      startIdx,
      endIdx,
      spanRatio,
      showLabel: spanRatio >= 0.14 || dates.length <= 4,
      colorRgb: cur.colorRgb,
      estimated: cur.estimated,
    });
  }

  for (let i = 0; i < spans.length - 1; i += 1) {
    const cur = spans[i];
    const next = spans[i + 1];
    if (next.startIdx >= cur.endIdx) {
      cur.endCoordDate = next.startDate;
      const visualSpan = next.startIdx - cur.startIdx;
      const visualRatio = visualSpan / Math.max(1, dates.length);
      cur.showLabel = visualRatio >= 0.14 || dates.length <= 4;
    }
  }

  return spans;
}

export function getVersionTransitionDates(spans: GameVersionSpan[]): string[] {
  return spans.filter((s) => s.startIdx > 0).map((s) => s.startDate);
}

export function computeVersionSummary(
  dates: string[],
  values: Array<number | null>,
  span: GameVersionSpan
): VersionPeriodSummary {
  const slice: number[] = [];
  for (let i = span.startIdx; i <= span.endIdx && i < dates.length; i += 1) {
    const v = values[i];
    if (v !== null && v !== undefined && Number.isFinite(v)) {
      slice.push(v);
    }
  }
  const startVal = slice.length > 0 ? slice[0] : null;
  const endVal = slice.length > 0 ? slice[slice.length - 1] : null;
  const avgVal =
    slice.length > 0
      ? Number((slice.reduce((a, b) => a + b, 0) / slice.length).toFixed(2))
      : null;
  const netChange =
    startVal !== null && endVal !== null ? Number((endVal - startVal).toFixed(4)) : null;

  return {
    version: span.version,
    startDate: span.startDate,
    endDate: span.endDate,
    dayCount: span.endIdx - span.startIdx + 1,
    startVal,
    endVal,
    avgVal,
    netChange,
    estimated: span.estimated,
  };
}
