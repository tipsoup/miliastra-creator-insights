import {
  WINDOW_CMD_SOURCE,
  WINDOW_MSG_SOURCE,
  matchCreatorEndpoint,
  type WindowCapturedMessage,
  type WindowSyncCommand,
} from './protocol';

const API_PREFIX = '/kolugc_hch/common/v1';

let observedApiOrigin =
  window.location.hostname.includes('hoyoverse.com')
    ? 'https://sg-api-hoyocreators.hoyoverse.com'
    : 'https://api-micreator.mihoyo.com';

let observedGameBiz =
  window.location.hostname.includes('hoyoverse.com') ? 'hk4e_global' : 'hk4e_cn';

function rememberApiContext(urlStr: string): void {
  try {
    const u = new URL(urlStr, window.location.href);
    observedApiOrigin = u.origin;
    const biz = u.searchParams.get('game_biz');
    if (biz === 'hk4e_cn' || biz === 'hk4e_global') observedGameBiz = biz;
  } catch {
    // ignore invalid URL
  }
}

function postCaptured(msg: WindowCapturedMessage): void {
  try {
    window.postMessage(msg, window.location.origin);
  } catch {
    // ignore cross-context posting errors
  }
}

function sleepWithJitter(baseMs: number): Promise<void> {
  const safeBase = Math.max(500, baseMs);
  const jitter = Math.round((Math.random() * 2 - 1) * 150);
  return new Promise((resolve) => setTimeout(resolve, Math.max(400, safeBase + jitter)));
}

const originalFetch = window.fetch;
const mciMainGuard = window as unknown as Record<string, unknown>;

// 1. Non-invasive fetch observer
(() => {
  if (mciMainGuard.__MCI_MAIN_INSTALLED__) return;
  if (typeof originalFetch !== 'function') return;

  window.fetch = async function patchedFetch(
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> {
    const response = await originalFetch.call(this, input, init);
    try {
      const urlStr =
        typeof input === 'string'
          ? input
          : input instanceof URL
          ? input.href
          : input?.url ?? '';
      const kind = matchCreatorEndpoint(urlStr);
      if (kind && response.ok) {
        rememberApiContext(urlStr);
        const cloned = response.clone();
        cloned
          .json()
          .then((payload) => {
            postCaptured({
              source: WINDOW_MSG_SOURCE,
              kind: 'API_RESPONSE',
              endpointKind: kind,
              url: urlStr,
              payload,
            });
          })
          .catch(() => {
            // ignore non-json responses
          });
      }
    } catch {
      // Never affect host page fetch behavior
    }
    return response;
  };
})();

// 2. Non-invasive XMLHttpRequest observer
(() => {
  if (mciMainGuard.__MCI_MAIN_INSTALLED__) return;
  const OrigOpen = XMLHttpRequest.prototype.open;
  const OrigSend = XMLHttpRequest.prototype.send;
  const urlMap = new WeakMap<XMLHttpRequest, string>();

  XMLHttpRequest.prototype.open = function patchedOpen(
    method: string,
    url: string | URL,
    asyncFlag?: boolean,
    username?: string | null,
    password?: string | null
  ): void {
    try {
      urlMap.set(this, typeof url === 'string' ? url : url.href);
    } catch {
      // ignore
    }
    return OrigOpen.call(
      this,
      method,
      url,
      asyncFlag !== undefined ? asyncFlag : true,
      username ?? null,
      password ?? null
    );
  };

  XMLHttpRequest.prototype.send = function patchedSend(
    body?: Document | XMLHttpRequestBodyInit | null
  ): void {
    try {
      const urlStr = urlMap.get(this) ?? '';
      const kind = matchCreatorEndpoint(urlStr);
      if (kind) {
        this.addEventListener('load', () => {
          try {
            if (this.status >= 200 && this.status < 300 && this.responseText) {
              rememberApiContext(urlStr);
              const payload = JSON.parse(this.responseText);
              postCaptured({
                source: WINDOW_MSG_SOURCE,
                kind: 'API_RESPONSE',
                endpointKind: kind,
                url: urlStr,
                payload,
              });
            }
          } catch {
            // ignore parse errors
          }
        });
      }
    } catch {
      // ignore
    }
    return OrigSend.call(this, body);
  };
})();

// 3. Safe read-only active sync handler with exponential backoff on 429/5xx
async function fetchJsonWithCreds(url: string): Promise<unknown> {
  const maxRetries = 3;
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < maxRetries; attempt += 1) {
    try {
      // Active sync posts each payload itself. Avoid a second ingestion via patchedFetch.
      const resp = await originalFetch.call(window, url, {
        method: 'GET',
        credentials: 'include',
      });
      if (resp.status === 429 || resp.status >= 500) {
        lastErr = new Error(`HTTP ${resp.status}`);
        await sleepWithJitter(800 * 2 ** attempt);
        continue;
      }
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const payload = await resp.json();
      if (payload?.retcode !== 0 || !payload.data) {
        lastErr = new Error(`API retcode=${String(payload?.retcode ?? 'invalid')}`);
        break;
      }
      return payload;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxRetries - 1) {
        await sleepWithJitter(800 * 2 ** attempt);
      }
    }
  }
  throw lastErr ?? new Error('Request failed');
}

interface RawStatLike {
  metric_type?: string;
  cur?: string | number | null;
  delta?: string | number | null;
  cur_invalid?: boolean;
  delta_invalid?: boolean;
}

function computeRawStatsSig(stats?: RawStatLike[]): string {
  if (!Array.isArray(stats) || stats.length === 0) return '';
  return stats
    .map((s) => {
      const k = String(s.metric_type ?? '');
      const cur = s.cur_invalid ? 'inv' : String(s.cur ?? '');
      const del = s.delta_invalid ? 'inv' : String(s.delta ?? '');
      return `${k}:${cur}:${del}`;
    })
    .sort()
    .join('|');
}

async function runActiveSync(cmd: WindowSyncCommand): Promise<void> {
  try {
    const langParam = observedGameBiz === 'hk4e_cn' ? 'zh-cn' : 'en-us';
    const basicUrl = `${observedApiOrigin}${API_PREFIX}/creator/basic_info?lang=${langParam}&game_biz=${observedGameBiz}&need_ra_game_info=true`;
    const basicPayload = (await fetchJsonWithCreds(basicUrl)) as {
      retcode?: number;
      data?: { current_role_account?: { uid?: string; region?: string } };
    };
    postCaptured({
      source: WINDOW_MSG_SOURCE,
      kind: 'API_RESPONSE',
      endpointKind: 'basic_info',
      url: basicUrl,
      payload: basicPayload,
    });

    const uid = basicPayload?.data?.current_role_account?.uid || cmd.uid;
    const region = basicPayload?.data?.current_role_account?.region || cmd.region;
    if (!uid || !region) {
      throw new Error('未检测到已登录的创作者角色信息，请先在页面完成登录。');
    }

    const userUrl = `${observedApiOrigin}${API_PREFIX}/data/get_user_info?lang=${langParam}&game_biz=${observedGameBiz}&uid=${encodeURIComponent(
      uid
    )}&region=${encodeURIComponent(region)}`;
    const userPayload = (await fetchJsonWithCreds(userUrl)) as {
      data?: { today_str?: string; today_stats?: RawStatLike[] };
    };
    postCaptured({
      source: WINDOW_MSG_SOURCE,
      kind: 'API_RESPONSE',
      endpointKind: 'get_user_info',
      url: userUrl,
      payload: userPayload,
    });

    const userTodayStr = userPayload?.data?.today_str ?? '';
    const userStatsSig = computeRawStatsSig(userPayload?.data?.today_stats);
    const userUnchanged =
      Boolean(cmd.knownUserTodayStr) &&
      userTodayStr === cmd.knownUserTodayStr &&
      userStatsSig === (cmd.knownUserStatsSig ?? '');

    try {
      const levelUrl = `${observedApiOrigin}${API_PREFIX}/creator_level/get_level_detail?lang=${langParam}&game_biz=${observedGameBiz}&uid=${encodeURIComponent(
        uid
      )}&region=${encodeURIComponent(region)}&need_all_rewards=true`;
      const levelPayload = await fetchJsonWithCreds(levelUrl);
      postCaptured({
        source: WINDOW_MSG_SOURCE,
        kind: 'API_RESPONSE',
        endpointKind: 'get_level_detail',
        url: levelUrl,
        payload: levelPayload,
      });
    } catch {
      // Non-critical optional endpoint
    }

    if (cmd.minimalMode) {
      postCaptured({
        source: WINDOW_MSG_SOURCE,
        kind: 'SYNC_DONE',
        noChange: userUnchanged,
      });
      return;
    }

    const stageIds: string[] = [];
    const changedStageIds: string[] = [];
    let page = 1;
    const pageSize = 20;
    const delayBase = Math.max(500, cmd.stageDetailDelayMs || 600);

    while (page <= 10) {
      const listUrl = `${observedApiOrigin}${API_PREFIX}/data/get_stage_list?lang=${langParam}&game_biz=${observedGameBiz}&uid=${encodeURIComponent(
        uid
      )}&region=${encodeURIComponent(
        region
      )}&stage_name=&sort_type=STAGE_LIST_SORT_BY_POST_TIME_DESC&page_index=${page}&page_size=${pageSize}`;
      const listPayload = (await fetchJsonWithCreds(listUrl)) as {
        retcode?: number;
        data?: {
          stage_list?: Array<{
            base_info?: { stage_id?: string; latest_online_time?: number };
            today_stats?: RawStatLike[];
          }>;
          total?: number;
        };
      };
      postCaptured({
        source: WINDOW_MSG_SOURCE,
        kind: 'API_RESPONSE',
        endpointKind: 'get_stage_list',
        url: listUrl,
        payload: listPayload,
      });

      const items = listPayload?.data?.stage_list ?? [];
      for (const item of items) {
        const sid = item?.base_info?.stage_id;
        if (!sid) continue;
        stageIds.push(sid);
        const fp = cmd.knownStageFingerprints?.[sid];
        const curSig = computeRawStatsSig(item.today_stats);
        const onlineTs = item?.base_info?.latest_online_time;
        const stageMatch =
          fp &&
          fp.latestTodayStr === userTodayStr &&
          fp.latestOnlineTime === onlineTs &&
          fp.statsSig === curSig;
        if (!stageMatch) {
          changedStageIds.push(sid);
        }
      }
      if (items.length < pageSize) break;
      page += 1;
      await sleepWithJitter(delayBase);
    }

    if (
      userUnchanged &&
      changedStageIds.length === 0 &&
      typeof cmd.knownStageCount === 'number' &&
      stageIds.length === cmd.knownStageCount
    ) {
      postCaptured({
        source: WINDOW_MSG_SOURCE,
        kind: 'SYNC_DONE',
        noChange: true,
      });
      return;
    }

    for (const stageId of changedStageIds) {
      await sleepWithJitter(delayBase);
      const detailUrl = `${observedApiOrigin}${API_PREFIX}/data/get_stage_detail?lang=${langParam}&game_biz=${observedGameBiz}&uid=${encodeURIComponent(
        uid
      )}&region=${encodeURIComponent(region)}&stage_id=${encodeURIComponent(stageId)}`;
      const detailPayload = await fetchJsonWithCreds(detailUrl);
      postCaptured({
        source: WINDOW_MSG_SOURCE,
        kind: 'API_RESPONSE',
        endpointKind: 'get_stage_detail',
        url: detailUrl,
        payload: detailPayload,
      });
    }

    postCaptured({
      source: WINDOW_MSG_SOURCE,
      kind: 'SYNC_DONE',
      noChange: false,
    });
  } catch (err) {
    postCaptured({
      source: WINDOW_MSG_SOURCE,
      kind: 'SYNC_ERROR',
      error: err instanceof Error ? err.message : '主动同步失败',
    });
  }
}

if (!mciMainGuard.__MCI_MAIN_INSTALLED__) {
  mciMainGuard.__MCI_MAIN_INSTALLED__ = true;
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data as WindowSyncCommand | undefined;
    if (!data || data.source !== WINDOW_CMD_SOURCE) return;
    if (data.kind === 'ACTIVE_SYNC_REQUEST') {
      void runActiveSync(data);
    }
  });
}
