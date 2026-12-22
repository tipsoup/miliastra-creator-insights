import { describe, expect, it } from 'vitest';
import {
  formatDurationSeconds,
  formatMetricPoint,
  formatUnixTimestamp,
  toStoredMetricPoint,
} from '../src/core/precision';

describe('precision formatters', () => {
  it('formats PER_TEN_THOUSAND with 2-decimal precision vs 1-decimal UI display', () => {
    const stored = toStoredMetricPoint({
      metric_type: 'METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE',
      cur: '9345',
      cur_invalid: false,
      delta: '15',
      delta_invalid: false,
      value_type: 'METRIC_VALUE_TYPE_PER_TEN_THOUSAND',
    });
    const fmt = formatMetricPoint(stored);
    expect(fmt.exactDisplay).toBe('93.45%');
    expect(fmt.display).toBe('93.5%');
    expect(fmt.exactDeltaDisplay).toBe('+0.15%');
    expect(fmt.numericValue).toBeCloseTo(93.45, 5);
  });

  it('formats SCORE and SECOND accurately', () => {
    const score = formatMetricPoint(
      toStoredMetricPoint({
        metric_type: 'METRIC_USER_TYPE_PLAY_SCALE_CUMULATIVE',
        cur: '8765',
        cur_invalid: false,
        delta: '-125',
        delta_invalid: false,
        value_type: 'METRIC_VALUE_TYPE_SCORE',
      })
    );
    expect(score.exactDisplay).toBe('87.65');
    expect(score.exactDeltaDisplay).toBe('-1.25');

    const sec = formatMetricPoint(
      toStoredMetricPoint({
        metric_type: 'METRIC_STAGE_TYPE_AVG_TIME',
        cur: '325',
        cur_invalid: false,
        delta: '12',
        delta_invalid: false,
        value_type: 'METRIC_VALUE_TYPE_SECOND',
      })
    );
    expect(sec.display).toBe('5分25秒');
    expect(sec.exactDisplay).toBe('325s (5分25秒)');
    expect(formatDurationSeconds(45)).toBe('45秒');
  });

  it('respects cur_invalid and delta_invalid flags', () => {
    const invalidCur = formatMetricPoint(
      toStoredMetricPoint({
        metric_type: 'METRIC_STAGE_TYPE_ACTIVE_SCORE',
        cur: '0',
        cur_invalid: true,
        delta: '0',
        delta_invalid: true,
        value_type: 'METRIC_VALUE_TYPE_NORMAL',
      })
    );
    expect(invalidCur.isInvalid).toBe(true);
    expect(invalidCur.display).toBe('-');
  });

  it('formats Unix timestamps with region timezone offsets and localizes durations', () => {
    // 2026-12-16T13:29:00Z = 1797427740
    const ts = 1797427740;
    expect(formatUnixTimestamp(ts, 'cn_gf01')).toBe('2026-12-16 21:29 (UTC+8)');
    expect(formatUnixTimestamp(ts, 'os_usa')).toBe('2026-12-16 08:29 (UTC-5)');
    expect(formatDurationSeconds(325, 'en')).toBe('5m 25s');
    expect(formatDurationSeconds(45, 'zh-CN')).toBe('45秒');
    expect(formatDurationSeconds(45, 'en')).toBe('45s');
  });
});
