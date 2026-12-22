import { describe, expect, it } from 'vitest';
import {
  buildStepVerificationRows,
  locateSubscriberSeries,
  parseSvgPathPoints,
  solveFromSvgPath,
  solvePlusOneProbe,
  solveSubscriberWindow,
  stitchSubscriberHistory,
} from '../src/core/subscriberSolver';
import type { SubscriberAnchor, SubscriberWindowRecord } from '../src/core/types';

function makeDates(startDay: number, count: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const d = startDay + i;
    out.push(`2026-06-${String(d).padStart(2, '0')}`);
  }
  return out;
}

describe('subscriberSolver', () => {
  it('detects plaintext integer responses directly', () => {
    const dates = makeDates(1, 9);
    const vals = [10, 13, 15, 21, 29, 35, 39, 41, 51];
    const deltas = [0, 3, 2, 6, 8, 6, 4, 2, 10];
    const res = solveSubscriberWindow({
      dates,
      rawValues: vals,
      explicitDeltas: deltas,
      delta30Invalid: false,
      source: 'api',
    });
    expect(res.mode).toBe('plaintext');
    expect(res.trustLevel).toBe('exact');
    expect(res.spanDelta).toBe(41);
    expect(res.relativeValues).toEqual([0, 3, 5, 11, 19, 25, 29, 31, 41]);
  });

  it('solves floor-800 quantized series exactly including offset ranges', () => {
    const trueSeries = [0, 3, 5, 11, 19, 25, 29, 31, 41];
    const span = 41;
    const quantized = trueSeries.map((v) => Math.floor((v * 800) / span) + 200);
    const dates = makeDates(1, trueSeries.length);

    const res = solveSubscriberWindow({
      dates,
      rawValues: quantized,
      source: 'api',
    });

    expect(res.mode).toBe('quantized_floor');
    expect(res.trustLevel).toBe('high');
    expect(res.spanDelta).toBe(41);
    expect(res.quantizationScale).toBe(800);
    expect(res.relativeValues).toEqual(trueSeries);
    expect(res.hasMultiplicativeAmbiguity).toBe(true);
  });

  it('flags resolution saturation when span reaches or exceeds quantization scale', () => {
    const quantized = Array.from({ length: 801 }, (_, i) => i);
    const res = solveSubscriberWindow({
      dates: makeDates(1, quantized.length),
      rawValues: quantized,
      source: 'api',
    });
    expect(res.reasonCodes).toContain('resolution_saturated');
    expect(res.trustLevel).toBe('ambiguous');
  });

  it('marks noisy continuous ratios as untrusted when residual exceeds threshold', () => {
    const noisy = [0, 0.143, 0.389, 0.517, 0.771, 1];
    const res = solveSubscriberWindow({
      dates: makeDates(1, noisy.length),
      rawValues: noisy,
      source: 'api',
    });
    expect(res.mode).toBe('continuous_ratio');
    expect(res.trustLevel).toBe('untrusted');
    expect(res.reasonCodes).toContain('high_residual_untrusted');
  });

  it('parses SVG cubic-bezier curve path and stops before area-fill return segment', () => {
    const trueSeries = [0, 3, 5, 11, 19, 25, 29, 31, 41];
    const ys = trueSeries.map((v) => 200 - (Math.floor((v * 800) / 41) / 800) * 160);
    let d = `M 10 ${ys[0].toFixed(4)}`;
    for (let i = 1; i < ys.length; i += 1) {
      const x = 10 + i * 20;
      d += ` C ${x - 10} ${ys[i - 1].toFixed(4)} ${x - 10} ${ys[i].toFixed(4)} ${x} ${ys[i].toFixed(4)}`;
    }
    const areaD = `${d} L 170 200 L 10 200 Z`;
    const pts = parseSvgPathPoints(areaD);
    expect(pts.length).toBe(trueSeries.length);

    const solved = solveFromSvgPath(areaD, makeDates(1, trueSeries.length));
    expect(solved).not.toBeNull();
    expect(solved?.spanDelta).toBe(41);
    expect(solved?.relativeValues).toEqual(trueSeries);
  });

  it('stitches overlapping windows with anchors and detects overlap conflicts', () => {
    const w1Series = [0, 3, 5, 11, 19];
    const w1Dates = makeDates(1, 5);
    const w1Solved = solveSubscriberWindow({
      dates: w1Dates,
      rawValues: w1Series.map((v) => Math.floor((v * 800) / 19)),
    });

    const w2Series = [0, 6, 14, 20, 22]; // corresponds to [5, 11, 19, 25, 27] shifted by +5
    const w2Dates = makeDates(3, 5);
    const w2Solved = solveSubscriberWindow({
      dates: w2Dates,
      rawValues: w2Series.map((v) => Math.floor((v * 800) / 22)),
    });

    const win1: SubscriberWindowRecord = {
      id: 'cn_gf01:100000001:2026-06-05',
      accountKey: 'cn_gf01:100000001',
      endDate: '2026-06-05',
      dates: w1Dates,
      validMask: w1Dates.map(() => true),
      rawValues: w1Solved.rawValues,
      source: 'api',
      solverResult: w1Solved,
      updatedAt: 1,
    };
    const win2: SubscriberWindowRecord = {
      id: 'cn_gf01:100000001:2026-06-07',
      accountKey: 'cn_gf01:100000001',
      endDate: '2026-06-07',
      dates: w2Dates,
      validMask: w2Dates.map(() => true),
      rawValues: w2Solved.rawValues,
      source: 'api',
      solverResult: w2Solved,
      updatedAt: 2,
    };

    const anchor: SubscriberAnchor = {
      id: 'cn_gf01:100000001:2026-06-01',
      accountKey: 'cn_gf01:100000001',
      date: '2026-06-01',
      absoluteCount: 100,
      source: 'manual',
      createdAt: 1,
    };

    const stitched = stitchSubscriberHistory([win1, win2], [anchor]);
    expect(stitched).not.toBeNull();
    expect(stitched?.hasStitchConflict).toBe(false);
    expect(stitched?.latestAbsoluteCount).toBe(127);

    // Introduce conflicting overlap window
    const badSeries = [0, 1, 2, 3, 4];
    const badSolved = solveSubscriberWindow({
      dates: w2Dates,
      rawValues: badSeries.map((v) => Math.floor((v * 800) / 4)),
    });
    const badWin: SubscriberWindowRecord = {
      ...win2,
      solverResult: badSolved,
    };
    const conflict = stitchSubscriberHistory([win1, badWin], [anchor]);
    expect(conflict?.hasStitchConflict).toBe(true);
    expect(conflict?.overallTrust).toBe('untrusted');
  });

  it('locates residual subscriber trend series and solves +1 probe', () => {
    const found = locateSubscriberSeries([
      { metric_type: 'METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL' },
      { metric_type: 'METRIC_USER_TYPE_SUBSCRIBER_CUSTOM' },
    ]);
    expect(found?.metric_type).toBe('METRIC_USER_TYPE_SUBSCRIBER_CUSTOM');

    const probe = solvePlusOneProbe(41 / 42);
    expect(probe.ok).toBe(true);
    expect(probe.roundedInteger).toBe(41);
  });

  it('auto-infers zero anchor when leading days are invalid and builds step verification rows', () => {
    const dates = makeDates(1, 7);
    const validMask = [false, false, true, true, true, true, true];
    const trueTail = [0, 3, 5, 11, 19];
    const rawValues: Array<number | null> = [
      null,
      null,
      ...trueTail.map((v) => Math.floor((v * 800) / 19)),
    ];
    const solved = solveSubscriberWindow({ dates, rawValues, validMask, source: 'api' });
    const win: SubscriberWindowRecord = {
      id: 'cn_gf01:100000001:2026-06-07',
      accountKey: 'cn_gf01:100000001',
      endDate: '2026-06-07',
      dates,
      validMask,
      rawValues,
      source: 'api',
      solverResult: solved,
      updatedAt: 1,
    };

    const stitched = stitchSubscriberHistory([win], []);
    expect(stitched).not.toBeNull();
    expect(stitched?.hasAnchor).toBe(true);
    expect(stitched?.anchorUsed?.source).toBe('auto_zero');
    expect(stitched?.latestAbsoluteCount).toBe(19);

    const rows = buildStepVerificationRows(solved, 0);
    expect(rows.length).toBe(5);
    expect(rows[rows.length - 1].reconstructedAbsolute).toBe(19);
  });

  it('reconstructs large spans above 2000 (Δ = 3650)', () => {
    const dates = makeDates(1, 20);
    const trueRel = [
      0, 142, 313, 509, 741, 962, 1187, 1403, 1652, 1891,
      2109, 2341, 2594, 2783, 2981, 3147, 3317, 3449, 3562, 3650,
    ];
    const rawValues = trueRel.map((v) => Math.floor((v * 10000) / 3650));

    const res = solveSubscriberWindow({ dates, rawValues, source: 'api' });
    expect(['high', 'ambiguous']).toContain(res.trustLevel);
    expect(res.spanDelta).toBe(3650);
    expect(res.relativeValues).toEqual(trueRel);
  });

  it('disambiguates an ambiguous window when stitched with an adjacent high-confidence window', () => {
    const w1Dates = makeDates(1, 6);
    const w1True = [0, 2, 5, 6, 9, 10];
    const w1Raw = w1True.map((v) => Math.floor((v * 800) / 10));
    const w1Solved = solveSubscriberWindow({ dates: w1Dates, rawValues: w1Raw, source: 'api' });
    // Window 2 overlaps days 2..6 with an extra day 7 at 2x scale + 1, making Δ = 21 unique
    const w2Dates = makeDates(2, 6);
    const w2True = [4, 10, 12, 18, 20, 25];
    const w2Raw = w2True.map((v) => Math.floor(((v - 4) * 800) / 21));
    const w2Solved = solveSubscriberWindow({ dates: w2Dates, rawValues: w2Raw, source: 'api' });

    const win1: SubscriberWindowRecord = {
      id: 'cn_gf01:100000001:2026-06-06',
      accountKey: 'cn_gf01:100000001',
      endDate: '2026-06-06',
      dates: w1Dates,
      validMask: w1Dates.map(() => true),
      rawValues: w1Raw,
      source: 'api',
      solverResult: { ...w1Solved, trustLevel: 'ambiguous' },
      updatedAt: 1,
    };
    const win2: SubscriberWindowRecord = {
      id: 'cn_gf01:100000001:2026-06-07',
      accountKey: 'cn_gf01:100000001',
      endDate: '2026-06-07',
      dates: w2Dates,
      validMask: w2Dates.map(() => true),
      rawValues: w2Raw,
      source: 'api',
      solverResult: { ...w2Solved, trustLevel: 'high' },
      updatedAt: 2,
    };

    const stitched = stitchSubscriberHistory([win1, win2], []);
    expect(stitched).not.toBeNull();
    expect(stitched?.hasStitchConflict).toBe(false);
    expect(stitched?.overallTrust).toBe('high');
    expect(stitched?.reasonCodes).toContain('cross_window_disambiguated');
    expect(stitched?.points.map((p) => p.relativeValue)).toEqual([0, 4, 10, 12, 18, 20, 25]);
  });
});
