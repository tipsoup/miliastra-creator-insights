import { describe, expect, it } from 'vitest';
import {
  computeVersionSummary,
  getVersionBandsForDates,
  getVersionTransitionDates,
} from '../src/core/gameVersions';

describe('gameVersions', () => {
  it('connects adjacent version bands cleanly without zero-width slivers and suppresses tiny sliver labels', () => {
    // 7-day range: 1 day in v7.2 (12-15) and 6 days in v7.3 (12-16..12-21)
    const dates = [
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
    ];
    const bands = getVersionBandsForDates(dates);
    expect(bands).toHaveLength(2);
    expect(bands[0].version).toBe('v7.2');
    expect(bands[0].endCoordDate).toBe('2026-12-16');
    // 1/7 = 14.28% >= 14% -> visible, or if 10 days with 1 day in v7.2 -> suppressed
    expect(bands[1].version).toBe('v7.3');
    expect(bands[1].showLabel).toBe(true);
    expect(getVersionTransitionDates(bands)).toEqual(['2026-12-16']);
  });

  it('suppresses overlapping label when a boundary version spans under 14% of visible dates', () => {
    const dates = [
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
    ];
    const bands = getVersionBandsForDates(dates);
    expect(bands).toHaveLength(2);
    expect(bands[0].showLabel).toBe(false);
    expect(bands[1].showLabel).toBe(true);
  });

  it('dynamically extrapolates 42-day versions beyond v7.3 and computes version summaries', () => {
    const dates = ['2026-12-16', '2026-12-20', '2027-01-27', '2027-02-01'];
    const values = [100, 120, 150, 180];
    const bands = getVersionBandsForDates(dates);
    expect(bands).toHaveLength(2);
    expect(bands[0].version).toBe('v7.3');
    expect(bands[1].version).toBe('v7.4*');
    expect(bands[1].estimated).toBe(true);

    const sum0 = computeVersionSummary(dates, values, bands[0]);
    const sum1 = computeVersionSummary(dates, values, bands[1]);
    expect(sum0.avgVal).toBe(110);
    expect(sum1.endVal).toBe(180);
    expect(sum1.netChange).toBe(30);
  });

  it('uses official Luna II / 月之二 naming on 2025-10-22 and rolls v7.8* to v8.0*', () => {
    const zhBands = getVersionBandsForDates(['2025-10-22', '2025-10-25'], 'zh-CN');
    const enBands = getVersionBandsForDates(['2025-10-22', '2025-10-25'], 'en');
    expect(zhBands[0].version).toBe('月之二');
    expect(enBands[0].version).toBe('Luna II');

    // v7.3 starts 2026-12-16; +5*42d = 2027-07-14 (v7.8*), +6*42d = 2027-08-25 (v8.0*)
    const futureBands = getVersionBandsForDates(['2027-07-14', '2027-08-25'], 'en');
    expect(futureBands.map((b) => b.version)).toEqual(['v7.8*', 'v8.0*']);
  });
});
