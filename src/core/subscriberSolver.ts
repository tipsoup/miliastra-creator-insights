import { KNOWN_USER_METRICS, parseSafeNumber } from './precision';
import type {
  PlusOneProbeResult,
  SolverCandidate,
  SolverMode,
  SolverResult,
  StepVerificationRow,
  StitchedSeriesResult,
  StitchedSubscriberPoint,
  SubscriberAnchor,
  SubscriberWindowRecord,
  TrendSeriesItem,
  TrustLevel,
} from './types';

const QUANTIZATION_SCALES = [800, 1000, 10000] as const;
const MAX_SEARCH_DELTA = 10000;

export interface SvgPoint {
  x: number;
  y: number;
}

export function locateSubscriberSeries(trendData: TrendSeriesItem[] | undefined): TrendSeriesItem | null {
  if (!Array.isArray(trendData) || trendData.length === 0) return null;
  const byName = trendData.find((item) =>
    /subscrib|follow|fans/i.test(item.metric_type || '')
  );
  if (byName) return byName;

  const residual = trendData.find(
    (item) => item.metric_type && !KNOWN_USER_METRICS.has(item.metric_type)
  );
  return residual ?? null;
}

export function parseSvgPathPoints(d: string): SvgPoint[] {
  if (!d || typeof d !== 'string') return [];
  const tokens = d.match(/[MCLZ]|-?\d+(?:\.\d+)?/gi);
  if (!tokens) return [];

  const points: SvgPoint[] = [];
  let idx = 0;
  let cmd = '';

  const readNum = (): number | null => {
    if (idx >= tokens.length) return null;
    const val = Number(tokens[idx]);
    if (!Number.isFinite(val)) return null;
    idx += 1;
    return val;
  };

  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (/^[MCLZ]$/i.test(tok)) {
      cmd = tok.toUpperCase();
      idx += 1;
      if (cmd === 'Z') break;
      continue;
    }

    if (cmd === 'M' || cmd === 'L') {
      const x = readNum();
      const y = readNum();
      if (x === null || y === null) break;
      if (points.length > 0 && x <= points[points.length - 1].x + 1e-6) {
        // Area-fill closing drop or baseline return path; stop collecting curve vertices.
        break;
      }
      points.push({ x, y });
    } else if (cmd === 'C') {
      const c1x = readNum();
      const c1y = readNum();
      const c2x = readNum();
      const c2y = readNum();
      const x = readNum();
      const y = readNum();
      if (
        c1x === null ||
        c1y === null ||
        c2x === null ||
        c2y === null ||
        x === null ||
        y === null
      ) {
        break;
      }
      if (points.length > 0 && x <= points[points.length - 1].x + 1e-6) {
        break;
      }
      points.push({ x, y });
    } else {
      idx += 1;
    }
  }

  return points;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(Math.round(a));
  let y = Math.abs(Math.round(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function isNearInteger(x: number, tol = 0.035): boolean {
  return Math.abs(x - Math.round(x)) <= tol;
}

function solveQuantizedExact(
  qValues: number[],
  scale: number,
  rounding: 'floor' | 'round',
  ratios: number[]
): SolverCandidate[] {
  const candidates: SolverCandidate[] = [];

  // Pre-select up to 4 distinct non-boundary probe indices for fast O(1) rejection of invalid d
  const probeIndices: number[] = [];
  const seenQ = new Set<number>();
  for (let i = 0; i < qValues.length && probeIndices.length < 4; i += 1) {
    const q = qValues[i];
    if (q > 0 && q < scale && !seenQ.has(q)) {
      seenQ.add(q);
      probeIndices.push(i);
    }
  }

  for (let d = 1; d <= MAX_SEARCH_DELTA; d += 1) {
    let probeOk = true;
    for (let p = 0; p < probeIndices.length; p += 1) {
      const q = qValues[probeIndices[p]];
      const lo =
        rounding === 'floor'
          ? Math.ceil((q * d) / scale)
          : Math.ceil(((2 * q - 1) * d) / (2 * scale));
      const hi =
        rounding === 'floor'
          ? Math.ceil(((q + 1) * d) / scale) - 1
          : Math.ceil(((2 * q + 1) * d) / (2 * scale)) - 1;
      if (lo > hi) {
        probeOk = false;
        break;
      }
    }
    if (!probeOk) continue;

    const reconstructed: number[] = [];
    let ok = true;

    for (let i = 0; i < qValues.length; i += 1) {
      const q = qValues[i];
      let lo: number;
      let hi: number;
      if (rounding === 'floor') {
        lo = Math.ceil((q * d) / scale);
        hi = Math.ceil(((q + 1) * d) / scale) - 1;
      } else {
        lo = Math.ceil(((2 * q - 1) * d) / (2 * scale));
        hi = Math.ceil(((2 * q + 1) * d) / (2 * scale)) - 1;
      }
      if (lo > hi) {
        ok = false;
        break;
      }
      const chosen =
        lo === hi
          ? lo
          : Math.max(lo, Math.min(hi, Math.round(ratios[i] * d)));
      const verified =
        rounding === 'floor'
          ? Math.floor((chosen * scale) / d) === q
          : Math.round((chosen * scale) / d) === q;
      if (!verified) {
        ok = false;
        break;
      }
      reconstructed.push(chosen);
    }

    if (ok) {
      let loss = 0;
      let maxErr = 0;
      for (let i = 0; i < reconstructed.length; i += 1) {
        const predRatio =
          rounding === 'floor'
            ? Math.floor((reconstructed[i] * scale) / d) / scale
            : Math.round((reconstructed[i] * scale) / d) / scale;
        const err = Math.abs(predRatio - ratios[i]);
        loss += err * err;
        if (err > maxErr) maxErr = err;
      }
      const rmsErr = Math.sqrt(loss / Math.max(1, reconstructed.length));
      candidates.push({
        spanDelta: d,
        loss,
        maxErr,
        rmsErr,
        values: reconstructed,
      });
    }
  }

  return candidates;
}

function solveContinuousRatios(ratios: number[], maxDelta = 500): SolverCandidate[] {
  const candidates: SolverCandidate[] = [];
  for (let d = 1; d <= maxDelta; d += 1) {
    let loss = 0;
    let maxErr = 0;
    const values: number[] = [];
    for (const r of ratios) {
      const scaled = r * d;
      const rounded = Math.round(scaled);
      const err = Math.abs(scaled - rounded);
      loss += err * err;
      if (err > maxErr) maxErr = err;
      values.push(rounded);
    }
    const rmsErr = Math.sqrt(loss / Math.max(1, ratios.length));
    candidates.push({ spanDelta: d, loss, maxErr, rmsErr, values });
  }
  candidates.sort((a, b) => a.loss - b.loss || a.spanDelta - b.spanDelta);
  return candidates;
}

function computeDeltas(
  values: Array<number | null>,
  validMask: boolean[]
): Array<number | null> {
  const deltas: Array<number | null> = [];
  let prevValid: number | null = null;
  for (let i = 0; i < values.length; i += 1) {
    const cur = values[i];
    if (!validMask[i] || cur === null) {
      deltas.push(null);
      continue;
    }
    if (prevValid === null) {
      deltas.push(0);
    } else {
      deltas.push(cur - prevValid);
    }
    prevValid = cur;
  }
  return deltas;
}

export interface SolveTrendInput {
  dates: string[];
  rawValues: Array<number | null>;
  validMask?: boolean[];
  explicitDeltas?: Array<number | null>;
  delta30Invalid?: boolean;
  source?: 'api' | 'svg';
}

export function solveSubscriberWindow(input: SolveTrendInput): SolverResult {
  const { dates, rawValues, explicitDeltas, delta30Invalid, source = 'api' } = input;
  const validMask =
    input.validMask ??
    rawValues.map((v) => v !== null && Number.isFinite(v));

  const validIndices: number[] = [];
  const validNums: number[] = [];
  for (let i = 0; i < rawValues.length; i += 1) {
    const v = rawValues[i];
    if (validMask[i] && v !== null && Number.isFinite(v)) {
      validIndices.push(i);
      validNums.push(v);
    }
  }

  if (validNums.length === 0) {
    return {
      mode: 'unsolvable',
      trustLevel: 'untrusted',
      dates,
      validMask,
      rawValues,
      relativeValues: rawValues.map(() => null),
      dailyDeltas: rawValues.map(() => null),
      spanDelta: null,
      quantizationScale: null,
      rmsError: 0,
      maxError: 0,
      candidates: [],
      hasMultiplicativeAmbiguity: false,
      reasonCodes: ['no_valid_points'],
      diagnosticMessage: '当前窗口内没有有效的订阅趋势数据点。',
    };
  }

  const minVal = Math.min(...validNums);
  const maxVal = Math.max(...validNums);
  const rawSpan = maxVal - minVal;

  // 1. Flat series
  if (rawSpan < 1e-9) {
    const isPlain =
      source === 'api' &&
      delta30Invalid === false &&
      validNums.every((v) => Number.isInteger(v));
    const rel = rawValues.map((v, idx) => (validMask[idx] && v !== null ? 0 : null));
    const deltas = rawValues.map((v, idx) => (validMask[idx] && v !== null ? 0 : null));
    return {
      mode: isPlain ? 'plaintext' : 'flat',
      trustLevel: isPlain ? 'exact' : 'high',
      dates,
      validMask,
      rawValues,
      relativeValues: rel,
      dailyDeltas: deltas,
      spanDelta: 0,
      quantizationScale: null,
      rmsError: 0,
      maxError: 0,
      candidates: [],
      hasMultiplicativeAmbiguity: false,
      reasonCodes: isPlain ? ['plaintext_flat'] : ['flat_series'],
      diagnosticMessage: isPlain
        ? '接口返回明文整数（区间净变化为 0）。'
        : '统计窗口内曲线持平（区间净变化为 0）。',
    };
  }

  const allIntegers = validNums.every((v) => Number.isInteger(v));

  // 2. Check plaintext integer mode when API explicitly confirms raw deltas
  if (source === 'api' && allIntegers && delta30Invalid === false && explicitDeltas) {
    let matchesDeltas = true;
    let prev: number | null = null;
    for (let i = 0; i < rawValues.length; i += 1) {
      if (!validMask[i] || rawValues[i] === null) continue;
      const cur = rawValues[i] as number;
      if (prev !== null && explicitDeltas[i] !== null && cur - prev !== explicitDeltas[i]) {
        matchesDeltas = false;
        break;
      }
      prev = cur;
    }
    if (matchesDeltas) {
      const rel = rawValues.map((v, idx) =>
        validMask[idx] && v !== null ? v - minVal : null
      );
      return {
        mode: 'plaintext',
        trustLevel: 'exact',
        dates,
        validMask,
        rawValues,
        relativeValues: rel,
        dailyDeltas: computeDeltas(rel, validMask),
        spanDelta: rawSpan,
        quantizationScale: null,
        rmsError: 0,
        maxError: 0,
        candidates: [
          {
            spanDelta: rawSpan,
            loss: 0,
            maxErr: 0,
            rmsErr: 0,
            values: validNums.map((v) => v - minVal),
          },
        ],
        hasMultiplicativeAmbiguity: false,
        reasonCodes: ['plaintext_verified'],
        diagnosticMessage: `接口直出明文整数，30日净跨度为 ${rawSpan}。`,
      };
    }
  }

  // 3. Normalized ratios in [0, 1]
  const ratios = validNums.map((v) => (v - minVal) / rawSpan);

  // 4. Detect quantized integer grid (scale = 800, 1000, 10000)
  for (const scale of QUANTIZATION_SCALES) {
    const rawMatchesScale = allIntegers && Math.abs(rawSpan - scale) < 1e-6;
    const ratioMatchesScale =
      scale === 800 && ratios.every((r) => isNearInteger(r * scale, 0.035));

    if (rawMatchesScale || ratioMatchesScale) {
      const qValues = rawMatchesScale
        ? validNums.map((v) => Math.round(v - minVal))
        : ratios.map((r) => Math.round(r * scale));

      const floorCandidates = solveQuantizedExact(qValues, scale, 'floor', ratios);
      const roundCandidates = solveQuantizedExact(qValues, scale, 'round', ratios);

      // Prefer floor if it yields smaller or equal smallest spanDelta and lower error
      let mode: SolverMode = 'quantized_floor';
      let picked = floorCandidates;
      if (
        floorCandidates.length === 0 ||
        (roundCandidates.length > 0 &&
          roundCandidates[0].spanDelta < floorCandidates[0].spanDelta)
      ) {
        mode = 'quantized_round';
        picked = roundCandidates;
      } else if (
        floorCandidates.length > 0 &&
        roundCandidates.length > 0 &&
        roundCandidates[0].spanDelta === floorCandidates[0].spanDelta &&
        roundCandidates[0].loss < floorCandidates[0].loss * 0.5
      ) {
        mode = 'quantized_round';
        picked = roundCandidates;
      }

      if (picked.length > 0) {
        const best = picked[0];
        const primitive = best.spanDelta;
        const nonMultipleAlternatives = picked
          .filter((c) => c.spanDelta % primitive !== 0 && c.spanDelta <= primitive * 4)
          .slice(0, 5);
        const hasMultiple = picked.some((c) => c.spanDelta > primitive && c.spanDelta % primitive === 0);
        const saturated = primitive >= scale;

        let trustLevel: TrustLevel = 'high';
        const reasonCodes: string[] = [
          mode === 'quantized_floor' ? `quantized_floor_${scale}` : `quantized_round_${scale}`,
        ];

        if (saturated) {
          trustLevel = 'ambiguous';
          reasonCodes.push('resolution_saturated');
        } else if (nonMultipleAlternatives.length > 0) {
          trustLevel = 'ambiguous';
          reasonCodes.push('multiple_primitive_candidates');
        } else if (hasMultiple) {
          reasonCodes.push('k_fold_scaling_possible');
        }

        const rel: Array<number | null> = rawValues.map(() => null);
        for (let k = 0; k < validIndices.length; k += 1) {
          rel[validIndices[k]] = best.values[k];
        }

        return {
          mode,
          trustLevel,
          dates,
          validMask,
          rawValues,
          relativeValues: rel,
          dailyDeltas: computeDeltas(rel, validMask),
          spanDelta: best.spanDelta,
          quantizationScale: scale,
          rmsError: best.rmsErr,
          maxError: best.maxErr,
          candidates: picked.slice(0, 8),
          hasMultiplicativeAmbiguity: hasMultiple,
          reasonCodes,
          diagnosticMessage: saturated
            ? `检测到 ${scale} 阶整数定量映射，但最优跨度 Δ=${best.spanDelta} 已超过量化分辨率 ${scale}，存在相邻数值混叠风险。`
            : `命中 ${scale} 阶${mode === 'quantized_floor' ? '向下取整' : '四舍五入'}精确区间解，最简跨度 Δ=${best.spanDelta}${
                hasMultiple ? '（理论上存在整数倍同构，可用历史重叠或 +1 校准确认）' : ''
              }。`,
        };
      }
    }
  }

  // 5. Fallback: if raw integers have no quantization match and no delta_30_day metadata, check if clean integer step series
  if (source === 'api' && allIntegers && rawSpan <= 500) {
    const diffs: number[] = [];
    for (let i = 1; i < validNums.length; i += 1) {
      const d = validNums[i] - validNums[i - 1];
      if (d !== 0) diffs.push(Math.abs(d));
    }
    const commonDiv = diffs.reduce((acc, cur) => gcd(acc, cur), 0);
    if (commonDiv === 1) {
      const rel = rawValues.map((v, idx) =>
        validMask[idx] && v !== null ? v - minVal : null
      );
      return {
        mode: 'plaintext',
        trustLevel: 'high',
        dates,
        validMask,
        rawValues,
        relativeValues: rel,
        dailyDeltas: computeDeltas(rel, validMask),
        spanDelta: rawSpan,
        quantizationScale: null,
        rmsError: 0,
        maxError: 0,
        candidates: [
          {
            spanDelta: rawSpan,
            loss: 0,
            maxErr: 0,
            rmsErr: 0,
            values: validNums.map((v) => v - minVal),
          },
        ],
        hasMultiplicativeAmbiguity: false,
        reasonCodes: ['integer_gcd_1'],
        diagnosticMessage: `数据为互素整数序列，推测为明文数值（跨度 Δ=${rawSpan}）。`,
      };
    }
  }

  // 6. Continuous rational L2 fallback (or SVG continuous path)
  const continuousCandidates = solveContinuousRatios(ratios, 500);
  const best = continuousCandidates[0];
  const isUntrusted = best.maxErr > 0.08 || best.rmsErr > 0.04;
  const rel: Array<number | null> = rawValues.map(() => null);
  for (let k = 0; k < validIndices.length; k += 1) {
    rel[validIndices[k]] = best.values[k];
  }

  const reasonCodes: string[] = [
    source === 'svg' ? 'svg_continuous_fit' : 'continuous_ratio_fit',
  ];
  if (isUntrusted) {
    reasonCodes.push('high_residual_untrusted');
  }

  return {
    mode: source === 'svg' ? 'svg_fallback' : 'continuous_ratio',
    trustLevel: isUntrusted ? 'untrusted' : 'ambiguous',
    dates,
    validMask,
    rawValues,
    relativeValues: rel,
    dailyDeltas: computeDeltas(rel, validMask),
    spanDelta: best.spanDelta,
    quantizationScale: null,
    rmsError: best.rmsErr,
    maxError: best.maxErr,
    candidates: continuousCandidates.slice(0, 8),
    hasMultiplicativeAmbiguity: true,
    reasonCodes,
    diagnosticMessage: isUntrusted
      ? `连续有理数拟合残差过高（maxErr=${best.maxErr.toFixed(4)}，rmsErr=${best.rmsErr.toFixed(4)}），数据可能存在加噪或协议变更，当前结果不可信。`
      : `使用连续有理数逼近得到候选跨度 Δ=${best.spanDelta}（maxErr=${best.maxErr.toFixed(4)}），建议通过历史锚点或 +1 校准确认。`,
  };
}

export function solveFromSvgPath(d: string, dates: string[]): SolverResult | null {
  const pts = parseSvgPathPoints(d);
  if (pts.length === 0 || pts.length !== dates.length) {
    return null;
  }
  const maxY = Math.max(...pts.map((p) => p.y));
  const minY = Math.min(...pts.map((p) => p.y));
  const spanY = maxY - minY;
  const rawValues = pts.map((p) => (spanY < 1e-9 ? 0 : (maxY - p.y) / spanY));
  return solveSubscriberWindow({
    dates,
    rawValues,
    validMask: pts.map(() => true),
    source: 'svg',
  });
}

export function stitchSubscriberHistory(
  windows: SubscriberWindowRecord[],
  anchors: SubscriberAnchor[]
): StitchedSeriesResult | null {
  if (windows.length === 0) return null;

  const sortedWindows = [...windows].sort((a, b) => a.endDate.localeCompare(b.endDate));
  const sortedAnchors = [...anchors].sort((a, b) => a.date.localeCompare(b.date));

  const dayMap = new Map<
    string,
    {
      relativeValue: number | null;
      dailyDelta: number | null;
      trustLevel: TrustLevel;
      isValid: boolean;
      sourceWindowEndDate: string;
    }
  >();

  let hasStitchConflict = false;
  const reasonCodes = new Set<string>();

  for (const win of sortedWindows) {
    const res = win.solverResult;
    res.reasonCodes.forEach((c) => reasonCodes.add(c));

    // Check overlap against existing dayMap
    const overlappingDates = res.dates.filter((d, idx) => {
      const existing = dayMap.get(d);
      return (
        existing &&
        existing.isValid &&
        existing.relativeValue !== null &&
        res.validMask[idx] &&
        res.relativeValues[idx] !== null
      );
    });

    let scaleFactor = 1;
    let offset = 0;
    let effectiveRelValues = res.relativeValues;
    let effectiveDeltas = res.dailyDeltas;
    let effectiveTrust: TrustLevel = res.trustLevel;

    if (overlappingDates.length >= 2) {
      // Compare consecutive overlapping deltas to detect k-fold scaling, cross-window disambiguation, or conflict
      const firstDate = overlappingDates[0];
      let existingFirst = dayMap.get(firstDate)!.relativeValue as number;
      const newFirstIdx = res.dates.indexOf(firstDate);
      const newFirst = res.relativeValues[newFirstIdx] as number;
      const existingAllTrust = overlappingDates.every((d) => {
        const t = dayMap.get(d)?.trustLevel;
        return t === 'high' || t === 'exact';
      });
      const existingAllAmbiguous = overlappingDates.every(
        (d) => dayMap.get(d)?.trustLevel === 'ambiguous'
      );

      // Cross-window disambiguation Case A: existing dayMap is ambiguous, incoming window is high/exact
      let disambiguatedExisting = false;
      if (
        existingAllAmbiguous &&
        (res.trustLevel === 'high' || res.trustLevel === 'exact')
      ) {
        const matchingMultipliers: number[] = [];
        for (let m = 2; m <= 10; m += 1) {
          let allMatch = true;
          for (const d of overlappingDates) {
            const exVal = dayMap.get(d)!.relativeValue as number;
            const nIdx = res.dates.indexOf(d);
            const nVal = res.relativeValues[nIdx] as number;
            const expectedDelta = (exVal - existingFirst) * m;
            if (Math.abs(nVal - newFirst - expectedDelta) > 0.5) {
              allMatch = false;
              break;
            }
          }
          if (allMatch) matchingMultipliers.push(m);
        }
        if (matchingMultipliers.length === 1) {
          const m = matchingMultipliers[0];
          for (const pt of dayMap.values()) {
            if (pt.relativeValue !== null) pt.relativeValue = Math.round(pt.relativeValue * m);
            if (pt.dailyDelta !== null) pt.dailyDelta = Math.round(pt.dailyDelta * m);
            if (pt.trustLevel === 'ambiguous') pt.trustLevel = 'high';
          }
          existingFirst = dayMap.get(firstDate)!.relativeValue as number;
          scaleFactor = 1;
          offset = existingFirst - newFirst;
          disambiguatedExisting = true;
          reasonCodes.add('cross_window_disambiguated');
        }
      }

      // Cross-window disambiguation Case B: existing dayMap is high/exact, incoming window is ambiguous with candidates
      let disambiguatedIncoming = false;
      if (
        !disambiguatedExisting &&
        existingAllTrust &&
        res.trustLevel === 'ambiguous' &&
        res.candidates.length > 1
      ) {
        const matchingCandidates = res.candidates.filter((cand) => {
          const validVals = res.dates.map((_, i) => {
            if (!res.validMask[i]) return null;
            const vIdx = res.validMask.slice(0, i + 1).filter(Boolean).length - 1;
            return cand.values[vIdx] ?? null;
          });
          const candFirst = validVals[newFirstIdx];
          if (candFirst === null) return false;
          for (const d of overlappingDates) {
            const exVal = dayMap.get(d)!.relativeValue as number;
            const nIdx = res.dates.indexOf(d);
            const cVal = validVals[nIdx];
            if (cVal === null) return false;
            if (Math.abs(cVal - candFirst - (exVal - existingFirst)) > 0.5) {
              return false;
            }
          }
          return true;
        });

        if (matchingCandidates.length === 1) {
          const chosen = matchingCandidates[0];
          const rebuilt = res.dates.map((_, i) => {
            if (!res.validMask[i]) return null;
            const vIdx = res.validMask.slice(0, i + 1).filter(Boolean).length - 1;
            return chosen.values[vIdx] ?? null;
          });
          effectiveRelValues = rebuilt;
          effectiveDeltas = computeDeltas(rebuilt, res.validMask);
          effectiveTrust = 'high';
          const chosenFirst = effectiveRelValues[newFirstIdx] as number;
          scaleFactor = 1;
          offset = existingFirst - chosenFirst;
          disambiguatedIncoming = true;
          reasonCodes.add('cross_window_disambiguated');
        }
      }

      if (!disambiguatedExisting && !disambiguatedIncoming) {
        // Try matching deltas with candidate multiples if needed
        const candidateFactors = [1, 2, 3, 4, 0.5];
        let matchedFactor: number | null = null;
        for (const factor of candidateFactors) {
          let allOk = true;
          for (const d of overlappingDates) {
            const exVal = dayMap.get(d)!.relativeValue as number;
            const nIdx = res.dates.indexOf(d);
            const nVal = res.relativeValues[nIdx] as number;
            const predicted = existingFirst + (nVal - newFirst) * factor;
            if (Math.abs(predicted - exVal) > 0.5) {
              allOk = false;
              break;
            }
          }
          if (allOk) {
            matchedFactor = factor;
            break;
          }
        }

        if (matchedFactor === null) {
          hasStitchConflict = true;
          reasonCodes.add('stitch_conflict');
        } else {
          scaleFactor = matchedFactor;
          offset = existingFirst - newFirst * scaleFactor;
        }
      }
    } else if (overlappingDates.length === 1) {
      const d = overlappingDates[0];
      const exVal = dayMap.get(d)!.relativeValue as number;
      const nIdx = res.dates.indexOf(d);
      const nVal = res.relativeValues[nIdx] as number;
      offset = exVal - nVal;
    } else if (dayMap.size > 0) {
      // Disjoint windows with no overlap; shift after max existing relative value
      const existingMax = Math.max(
        0,
        ...Array.from(dayMap.values())
          .map((v) => v.relativeValue)
          .filter((v): v is number => v !== null)
      );
      offset = existingMax;
      reasonCodes.add('disjoint_window_gap');
    }

    for (let i = 0; i < res.dates.length; i += 1) {
      const d = res.dates[i];
      const isValid = res.validMask[i] && effectiveRelValues[i] !== null;
      const scaledRel = isValid
        ? Math.round((effectiveRelValues[i] as number) * scaleFactor + offset)
        : null;
      const scaledDelta =
        isValid && effectiveDeltas[i] !== null
          ? Math.round((effectiveDeltas[i] as number) * scaleFactor)
          : null;

      dayMap.set(d, {
        relativeValue: scaledRel,
        dailyDelta: scaledDelta,
        trustLevel: hasStitchConflict ? 'untrusted' : effectiveTrust,
        isValid,
        sourceWindowEndDate: win.endDate,
      });
    }
  }

  const sortedDates = Array.from(dayMap.keys()).sort((a, b) => a.localeCompare(b));

  // Resolve absolute offset from anchors
  let anchorUsed: SubscriberAnchor | null = null;
  let anchorShift: number | null = null;
  let anchorConflict = false;

  const validAnchors = sortedAnchors.filter((a) => {
    const pt = dayMap.get(a.date);
    return pt && pt.isValid && pt.relativeValue !== null;
  });

  if (validAnchors.length > 0) {
    anchorUsed = validAnchors[validAnchors.length - 1];
    const pt = dayMap.get(anchorUsed.date)!;
    anchorShift = anchorUsed.absoluteCount - (pt.relativeValue as number);

    for (const a of validAnchors) {
      const otherPt = dayMap.get(a.date)!;
      const expected = (otherPt.relativeValue as number) + anchorShift;
      if (Math.abs(expected - a.absoluteCount) > 0.5) {
        anchorConflict = true;
        reasonCodes.add('anchor_conflict');
        break;
      }
    }
  } else {
    // Check if earliest window has leading invalid days before the first valid point (implies 0 start)
    const earliestWin = sortedWindows[0];
    const firstValidIdx = earliestWin.validMask.findIndex(Boolean);
    if (firstValidIdx > 0) {
      const firstValidDate = earliestWin.dates[firstValidIdx];
      const firstPt = dayMap.get(firstValidDate);
      if (firstPt && firstPt.isValid && firstPt.relativeValue === 0) {
        anchorUsed = {
          id: `${earliestWin.accountKey}:auto_zero`,
          accountKey: earliestWin.accountKey,
          date: firstValidDate,
          absoluteCount: 0,
          source: 'auto_zero',
          note: '首日前存在空窗日，自动按 0 起步推算',
          createdAt: Date.now(),
        };
        anchorShift = 0;
        reasonCodes.add('auto_zero_inferred');
      } else {
        reasonCodes.add('missing_anchor');
      }
    } else {
      reasonCodes.add('missing_anchor');
    }
  }

  const points: StitchedSubscriberPoint[] = sortedDates.map((date) => {
    const item = dayMap.get(date)!;
    const absCount =
      anchorShift !== null && item.isValid && item.relativeValue !== null
        ? item.relativeValue + anchorShift
        : null;
    const pointTrust: TrustLevel =
      hasStitchConflict || anchorConflict ? 'untrusted' : item.trustLevel;

    return {
      date,
      relativeValue: item.relativeValue,
      absoluteCount: absCount,
      dailyDelta: item.dailyDelta,
      trustLevel: pointTrust,
      isValid: item.isValid,
      sourceWindowEndDate: item.sourceWindowEndDate,
    };
  });

  const latestValid = [...points].reverse().find((p) => p.isValid) ?? null;
  const latestWindow = sortedWindows[sortedWindows.length - 1];

  let overallTrust: TrustLevel = latestValid?.trustLevel ?? latestWindow.solverResult.trustLevel;
  if (hasStitchConflict || anchorConflict) {
    overallTrust = 'untrusted';
  } else if (!anchorUsed && overallTrust === 'high') {
    overallTrust = 'high';
  }

  const diagnosticParts: string[] = [latestWindow.solverResult.diagnosticMessage];
  if (!anchorUsed) {
    diagnosticParts.push('尚未设置绝对人数锚点，当前展示相对净增曲线；设置任意一天真实订阅数后即可换算全部绝对值。');
  } else if (anchorConflict) {
    diagnosticParts.push('检测到多个锚点之间存在数值冲突，请检查并清理错误锚点。');
  } else if (hasStitchConflict) {
    diagnosticParts.push('相邻时间窗口的重叠日期变化量不一致，已标记为不可信。');
  }

  return {
    points,
    latestAbsoluteCount: latestValid ? latestValid.absoluteCount : null,
    latestDelta: latestValid ? latestValid.dailyDelta : null,
    total30DaySpan: latestWindow.solverResult.spanDelta,
    overallTrust,
    hasAnchor: Boolean(anchorUsed),
    anchorUsed,
    hasStitchConflict: hasStitchConflict || anchorConflict,
    reasonCodes: Array.from(reasonCodes),
    diagnosticMessage: diagnosticParts.join(' '),
  };
}

export function buildStepVerificationRows(
  solver: SolverResult,
  baseOffset: number | null = 0
): StepVerificationRow[] {
  const rows: StepVerificationRow[] = [];
  const scale = solver.quantizationScale;
  const delta = solver.spanDelta;

  const minRaw = solver.rawValues
    .filter((v): v is number => v !== null)
    .reduce((m, v) => Math.min(m, v), Infinity);
  const maxRaw = solver.rawValues
    .filter((v): v is number => v !== null)
    .reduce((m, v) => Math.max(m, v), -Infinity);
  const rawSpan = maxRaw - minRaw;

  let i = 0;
  let levelIdx = 0;
  while (i < solver.dates.length) {
    if (!solver.validMask[i] || solver.relativeValues[i] === null) {
      i += 1;
      continue;
    }
    const rel = solver.relativeValues[i] as number;
    const raw = solver.rawValues[i];
    const startDate = solver.dates[i];
    let endDate = startDate;
    let j = i + 1;
    while (
      j < solver.dates.length &&
      solver.validMask[j] &&
      solver.relativeValues[j] === rel
    ) {
      endDate = solver.dates[j];
      j += 1;
    }

    let obsQ: number | null = null;
    let theoQ: number | null = null;
    if (scale && delta && delta > 0 && raw !== null && rawSpan > 0) {
      obsQ = Math.round(((raw - minRaw) / rawSpan) * scale);
      theoQ =
        solver.mode === 'quantized_round'
          ? Math.round((rel * scale) / delta)
          : Math.floor((rel * scale) / delta);
    }

    levelIdx += 1;
    rows.push({
      levelIndex: levelIdx,
      datesLabel: startDate === endDate ? startDate.slice(5) : `${startDate.slice(5)} ~ ${endDate.slice(5)}`,
      reconstructedRelative: rel,
      reconstructedAbsolute: baseOffset !== null ? rel + baseOffset : null,
      observedQuantized: obsQ,
      theoreticalQuantized: theoQ,
    });
    i = j;
  }

  return rows;
}

export function solvePlusOneProbe(yYesterday: number): PlusOneProbeResult {
  if (!Number.isFinite(yYesterday) || yYesterday <= 0 || yYesterday >= 1) {
    return {
      ok: false,
      estimatedTotalOrSpan: null,
      roundedInteger: null,
      residual: null,
    };
  }
  const est = yYesterday / (1 - yYesterday);
  const rounded = Math.round(est);
  const residual = Math.abs(est - rounded);
  return {
    ok: true,
    estimatedTotalOrSpan: est,
    roundedInteger: rounded,
    residual,
  };
}

export function extractTrendDatesAndValues(series: TrendSeriesItem): {
  dates: string[];
  rawValues: Array<number | null>;
  validMask: boolean[];
  explicitDeltas: Array<number | null>;
} {
  const stats = Array.isArray(series.daily_stats) ? series.daily_stats : [];
  if (stats.length > 0) {
    const dates = stats.map((s) => s.date);
    const validMask = stats.map((s) => !s.cur_invalid && parseSafeNumber(s.cur) !== null);
    const rawValues = stats.map((s) => (s.cur_invalid ? null : parseSafeNumber(s.cur)));
    const explicitDeltas = stats.map((s) => parseSafeNumber(s.delta));
    return { dates, rawValues, validMask, explicitDeltas };
  }

  const info = Array.isArray(series.daily_info) ? series.daily_info : [];
  const rawValues = info.map((v) => parseSafeNumber(v));
  const validMask = rawValues.map((v) => v !== null);
  const dates = info.map((_, i) => `day-${i + 1}`);
  return {
    dates,
    rawValues,
    validMask,
    explicitDeltas: info.map(() => null),
  };
}
