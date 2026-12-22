import { KNOWN_USER_METRICS } from './precision';
import type {
  ApiEnvelope,
  HealthLogEntry,
  HealthSeverity,
  SolverResult,
  StageDetailData,
  StageListData,
  UserInfoData,
} from './types';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function makeLog(
  accountKey: string,
  severity: HealthSeverity,
  code: string,
  title: string,
  detail: string,
  endpoint?: string
): HealthLogEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    accountKey,
    timestamp: Date.now(),
    severity,
    code,
    title,
    detail,
    endpoint,
  };
}

export function isValidDateStr(value: unknown): value is string {
  return typeof value === 'string' && DATE_RE.test(value);
}

export function validateUserInfoEnvelope(
  envelope: unknown,
  accountKey: string,
  nowMs = Date.now()
): { valid: boolean; logs: HealthLogEntry[] } {
  const logs: HealthLogEntry[] = [];
  const endpoint = 'data/get_user_info';

  if (!envelope || typeof envelope !== 'object') {
    logs.push(
      makeLog(
        accountKey,
        'upgrade_required',
        'schema_non_object',
        '接口返回结构异常，建议检查插件更新',
        'get_user_info 响应不是有效的 JSON 对象，已隔离本次数据以免污染历史记录。',
        endpoint
      )
    );
    return { valid: false, logs };
  }

  const env = envelope as Partial<ApiEnvelope<UserInfoData>>;
  if (env.retcode !== 0) {
    const isAuthError = env.retcode === -100 || env.retcode === 401;
    logs.push(
      makeLog(
        accountKey,
        isAuthError ? 'warning' : 'error',
        `api_retcode_${String(env.retcode)}`,
        isAuthError ? '登录状态已失效' : '接口返回业务错误',
        `retcode=${String(env.retcode)}, message=${String(env.message ?? 'unknown')}`,
        endpoint
      )
    );
    return { valid: false, logs };
  }

  const data = env.data;
  if (
    !data ||
    !isValidDateStr(data.today_str) ||
    !Array.isArray(data.today_stats) ||
    !Array.isArray(data.trend_data)
  ) {
    logs.push(
      makeLog(
        accountKey,
        'upgrade_required',
        'schema_drift_user_info',
        '创作者接口字段发生变更，建议更新插件',
        'get_user_info 缺少 today_str、today_stats 或 trend_data 核心字段，无法安全入库。',
        endpoint
      )
    );
    return { valid: false, logs };
  }

  // Check clock skew (today_str more than 2 days ahead of local clock)
  const parsedToday = Date.parse(`${data.today_str}T00:00:00Z`);
  if (Number.isFinite(parsedToday) && parsedToday - nowMs > 48 * 3600 * 1000) {
    logs.push(
      makeLog(
        accountKey,
        'warning',
        'future_date_skew',
        '检测到日期超前异常',
        `接口返回的 today_str (${data.today_str}) 明显超前于本地系统时间，请检查系统时区或设备时间。`,
        endpoint
      )
    );
  }

  // Check chronological ordering inside trend_data
  for (const series of data.trend_data) {
    if (Array.isArray(series.daily_stats) && series.daily_stats.length > 1) {
      for (let i = 1; i < series.daily_stats.length; i += 1) {
        const prev = series.daily_stats[i - 1]?.date;
        const cur = series.daily_stats[i]?.date;
        if (!isValidDateStr(prev) || !isValidDateStr(cur) || cur < prev) {
          logs.push(
            makeLog(
              accountKey,
              'warning',
              'trend_date_disorder',
              '趋势日期序列异常',
              `指标 ${series.metric_type} 的日期序列存在格式异常或非递增顺序（${prev} -> ${cur}）。`,
              endpoint
            )
          );
          break;
        }
      }
    }
  }

  // Detect completely unknown extra metrics beyond expected set + 1 subscriber trend
  const unknownTypes = data.trend_data
    .map((s) => s.metric_type)
    .filter((t) => t && !KNOWN_USER_METRICS.has(t));
  if (unknownTypes.length === 0) {
    logs.push(
      makeLog(
        accountKey,
        'info',
        'subscriber_series_missing',
        '未在趋势响应中找到订阅指标',
        '本次 get_user_info 响应仅包含已知 5 项基础指标，将尝试使用页面 SVG 路径作为兜底。',
        endpoint
      )
    );
  } else if (unknownTypes.length > 1) {
    logs.push(
      makeLog(
        accountKey,
        'warning',
        'multiple_unknown_trends',
        '发现新增未识别趋势指标',
        `trend_data 中存在多个未映射指标（${unknownTypes.join(', ')}），建议关注插件更新。`,
        endpoint
      )
    );
  }

  return { valid: true, logs };
}

export function validateStageListEnvelope(
  envelope: unknown,
  accountKey: string
): { valid: boolean; logs: HealthLogEntry[] } {
  const logs: HealthLogEntry[] = [];
  const endpoint = 'data/get_stage_list';
  if (!envelope || typeof envelope !== 'object') {
    logs.push(
      makeLog(
        accountKey,
        'upgrade_required',
        'schema_non_object_stage_list',
        '奇域列表接口返回异常，建议检查插件更新',
        'get_stage_list 响应不是有效的 JSON 对象。',
        endpoint
      )
    );
    return { valid: false, logs };
  }
  const env = envelope as Partial<ApiEnvelope<StageListData>>;
  if (env.retcode !== 0) {
    logs.push(
      makeLog(
        accountKey,
        'error',
        `stage_list_retcode_${String(env.retcode)}`,
        '奇域列表接口返回错误',
        `retcode=${String(env.retcode)}, message=${String(env.message ?? 'unknown')}`,
        endpoint
      )
    );
    return { valid: false, logs };
  }
  if (!env.data || !Array.isArray(env.data.stage_list)) {
    logs.push(
      makeLog(
        accountKey,
        'upgrade_required',
        'schema_drift_stage_list',
        '奇域列表结构变更，建议更新插件',
        'get_stage_list 缺少 stage_list 数组。',
        endpoint
      )
    );
    return { valid: false, logs };
  }
  return { valid: true, logs };
}

export function validateStageDetailEnvelope(
  envelope: unknown,
  accountKey: string
): { valid: boolean; logs: HealthLogEntry[] } {
  const logs: HealthLogEntry[] = [];
  const endpoint = 'data/get_stage_detail';
  if (!envelope || typeof envelope !== 'object') {
    logs.push(
      makeLog(
        accountKey,
        'upgrade_required',
        'schema_non_object_stage_detail',
        '奇域详情接口返回异常',
        'get_stage_detail 响应不是有效的 JSON 对象。',
        endpoint
      )
    );
    return { valid: false, logs };
  }
  const env = envelope as Partial<ApiEnvelope<StageDetailData>>;
  if (env.retcode !== 0) {
    logs.push(
      makeLog(
        accountKey,
        'error',
        `stage_detail_retcode_${String(env.retcode)}`,
        '奇域详情接口返回错误',
        `retcode=${String(env.retcode)}, message=${String(env.message ?? 'unknown')}`,
        endpoint
      )
    );
    return { valid: false, logs };
  }
  if (!env.data || !env.data.stage_info || !isValidDateStr(env.data.today_str)) {
    logs.push(
      makeLog(
        accountKey,
        'upgrade_required',
        'schema_drift_stage_detail',
        '奇域详情结构变更，建议更新插件',
        'get_stage_detail 缺少 stage_info 或 today_str。',
        endpoint
      )
    );
    return { valid: false, logs };
  }
  return { valid: true, logs };
}

export function evaluateSolverHealth(
  solver: SolverResult,
  accountKey: string
): HealthLogEntry[] {
  const logs: HealthLogEntry[] = [];

  if (solver.trustLevel === 'untrusted') {
    logs.push(
      makeLog(
        accountKey,
        'warning',
        solver.reasonCodes[0] ?? 'solver_untrusted',
        '订阅推算结果不可信',
        solver.diagnosticMessage,
        'subscriberSolver'
      )
    );
  } else if (solver.reasonCodes.includes('resolution_saturated')) {
    logs.push(
      makeLog(
        accountKey,
        'warning',
        'resolution_saturated',
        '订阅跨度超过量化分辨率',
        solver.diagnosticMessage,
        'subscriberSolver'
      )
    );
  } else if (solver.trustLevel === 'ambiguous') {
    logs.push(
      makeLog(
        accountKey,
        'info',
        'solver_ambiguous',
        '订阅推算存在多组候选解',
        solver.diagnosticMessage,
        'subscriberSolver'
      )
    );
  }

  return logs;
}

export function computeHighestSeverity(logs: HealthLogEntry[]): HealthSeverity | null {
  if (logs.length === 0) return null;
  const rank: Record<HealthSeverity, number> = {
    info: 1,
    warning: 2,
    error: 3,
    upgrade_required: 4,
  };
  let best: HealthSeverity | null = null;
  for (const l of logs) {
    if (!best || rank[l.severity] > rank[best]) {
      best = l.severity;
    }
  }
  return best;
}
