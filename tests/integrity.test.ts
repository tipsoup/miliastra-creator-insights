import { describe, expect, it } from 'vitest';
import {
  computeHighestSeverity,
  evaluateSolverHealth,
  validateStageDetailEnvelope,
  validateStageListEnvelope,
  validateUserInfoEnvelope,
} from '../src/core/integrity';
import { solveSubscriberWindow } from '../src/core/subscriberSolver';

describe('integrity validation', () => {
  const accountKey = 'cn_gf01:100000001';

  it('flags schema drift with upgrade_required severity', () => {
    const res = validateUserInfoEnvelope({ retcode: 0, message: 'OK', data: {} }, accountKey);
    expect(res.valid).toBe(false);
    expect(res.logs[0].severity).toBe('upgrade_required');
  });

  it('flags non-zero retcode with error or warning', () => {
    const authErr = validateUserInfoEnvelope({ retcode: -100, message: 'Not logged in' }, accountKey);
    expect(authErr.valid).toBe(false);
    expect(authErr.logs[0].severity).toBe('warning');

    const listErr = validateStageListEnvelope({ retcode: 500, message: 'Server error' }, accountKey);
    expect(listErr.valid).toBe(false);
    expect(listErr.logs[0].severity).toBe('error');

    const detailDrift = validateStageDetailEnvelope({ retcode: 0, data: {} }, accountKey);
    expect(detailDrift.valid).toBe(false);
    expect(detailDrift.logs[0].severity).toBe('upgrade_required');
  });

  it('detects date disorder and solver untrusted state', () => {
    const res = validateUserInfoEnvelope(
      {
        retcode: 0,
        message: 'OK',
        data: {
          today_str: '2026-06-05',
          today_stats: [],
          trend_data: [
            {
              metric_type: 'METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL',
              daily_stats: [
                { cur: '10', delta: '0', date: '2026-06-05', value_type: 'METRIC_VALUE_TYPE_NORMAL', cur_invalid: false },
                { cur: '12', delta: '2', date: '2026-06-04', value_type: 'METRIC_VALUE_TYPE_NORMAL', cur_invalid: false },
              ],
            },
          ],
        },
      },
      accountKey,
      Date.parse('2026-06-05T08:00:00Z')
    );
    expect(res.valid).toBe(true);
    expect(res.logs.some((l) => l.code === 'trend_date_disorder')).toBe(true);

    const noisySolver = solveSubscriberWindow({
      dates: ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04', '2026-06-05', '2026-06-06'],
      rawValues: [0, 0.143, 0.389, 0.517, 0.771, 1],
    });
    const solverLogs = evaluateSolverHealth(noisySolver, accountKey);
    expect(solverLogs.some((l) => l.severity === 'warning')).toBe(true);
    expect(computeHighestSeverity([...res.logs, ...solverLogs])).toBe('warning');
  });
});
