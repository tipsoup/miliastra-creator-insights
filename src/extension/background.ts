import { sanitizeAssetUrl } from '../core/assetUrl';
import { checkForUpdates } from '../core/updates';
import {
  computeHighestSeverity,
  evaluateSolverHealth,
  validateStageDetailEnvelope,
  validateStageListEnvelope,
  validateUserInfoEnvelope,
} from '../core/integrity';
import {
  parseHomepageLevelFallback,
  parseLevelDetailPayload,
} from '../core/levelParser';
import { KNOWN_USER_METRICS, parseSafeNumber, toStoredMetricPoint } from '../core/precision';
import {
  fetchStageReviewsOnDemand,
  fetchStageUpdateLog,
  fetchSubRepliesForFloor,
} from '../core/reviewsClient';
import {
  extractTrendDatesAndValues,
  locateSubscriberSeries,
  solveFromSvgPath,
  solveSubscriberWindow,
} from '../core/subscriberSolver';
import type {
  AccountProfile,
  ApiEnvelope,
  BasicInfoData,
  DailyStageRecord,
  DailyUserRecord,
  HealthSeverity,
  StageDetailData,
  StageInfoRecord,
  StageListData,
  StoredMetricPoint,
  SubscriberWindowRecord,
  UserInfoData,
} from '../core/types';
import {
  applyBackupImport,
  exportFilteredBackup,
  exportFullBackup,
  previewBackupImport,
} from '../storage/backup';
import {
  appendHealthLogs,
  clearAccountData,
  clearAllData,
  deleteReviewBookmark,
  getAccountPendingBookmarks,
  getCreatorLevel,
  getDashboardSnapshot,
  getSettings,
  getStageReviewBookmarks,
  getStageReviewsBundle,
  getStageUpdateLog,
  removeAnchor,
  saveSettings,
  updateReviewSubs,
  upsertAccount,
  upsertAnchor,
  upsertCreatorLevel,
  upsertDailyStageRecords,
  upsertDailyUserRecords,
  upsertReviewBookmark,
  upsertStageReviews,
  upsertStageUpdateLog,
  upsertStages,
  upsertSubscriberWindow,
} from '../storage/db';
import type { CapturedEndpointKind, RuntimeMessage, RuntimeResponse } from './protocol';

function extractUidRegionFromUrl(urlStr: string): { uid: string; region: string } | null {
  try {
    const u = new URL(urlStr);
    const uid = u.searchParams.get('uid');
    const region = u.searchParams.get('region') || 'cn_gf01';
    if (uid) return { uid, region };
  } catch {
    // ignore
  }
  return null;
}

async function resolveAccountKey(urlStr: string): Promise<string> {
  const fromUrl = extractUidRegionFromUrl(urlStr);
  if (fromUrl) return `${fromUrl.region}:${fromUrl.uid}`;
  const settings = await getSettings();
  return settings.activeAccountKey || 'cn_gf01:default';
}

async function updateBadge(severity: HealthSeverity | null): Promise<void> {
  await saveSettings({ badgeSeverity: severity });
  if (!chrome.action) return;
  try {
    if (!severity || severity === 'info') {
      await chrome.action.setBadgeText({ text: '' });
      return;
    }
    const text = severity === 'upgrade_required' ? 'UP' : '!';
    const color =
      severity === 'upgrade_required' || severity === 'error' ? '#dc2626' : '#d97706';
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color });
  } catch {
    // ignore badge errors
  }
}

async function handleIngestApi(
  endpointKind: CapturedEndpointKind,
  url: string,
  payload: unknown
): Promise<void> {
  const now = Date.now();

  if (endpointKind === 'basic_info') {
    const env = payload as Partial<ApiEnvelope<BasicInfoData>>;
    if (env?.retcode !== 0 || !env.data?.current_role_account?.uid) return;
    const role = env.data.current_role_account;
    const accountKey = `${role.region || 'cn_gf01'}:${role.uid}`;
    const profile: AccountProfile = {
      accountKey,
      uid: role.uid,
      region: role.region || 'cn_gf01',
      regionName: role.region_name || role.region || '默认服务器',
      nickname: env.data.ra_game_info?.nickname || `创作者 ${role.uid}`,
      avatarUrl: sanitizeAssetUrl(
        env.data.ra_game_info?.avatar_url ||
          env.data.ra_game_info?.head_icon ||
          env.data.ra_game_info?.avatar_icon ||
          role.avatar_url
      ),
      refreshHours: env.data.data_center_refresh_hours,
      updatedAt: now,
    };
    await upsertAccount(profile);
    const settings = await getSettings();
    if (!settings.activeAccountKey) {
      await saveSettings({ activeAccountKey: accountKey });
    }
    return;
  }

  const accountKey = await resolveAccountKey(url);
  const [region, uid] = accountKey.split(':');

  if (endpointKind === 'get_user_info') {
    const check = validateUserInfoEnvelope(payload, accountKey, now);
    if (check.logs.length > 0) {
      await appendHealthLogs(check.logs);
      await updateBadge(computeHighestSeverity(check.logs));
    }
    if (!check.valid) {
      await saveSettings({ lastSyncAt: now, lastSyncStatus: 'error' });
      return;
    }

    const data = (payload as ApiEnvelope<UserInfoData>).data;

    // Ensure an account profile exists even if basic_info wasn't seen yet
    await upsertAccount({
      accountKey,
      uid: uid || 'unknown',
      region: region || 'cn_gf01',
      regionName: region === 'cn_qd01' ? '世界树' : '天空岛',
      nickname: '',
      updatedAt: now,
    });

    const dailyMap = new Map<string, Record<string, StoredMetricPoint>>();
    const ensureDay = (date: string) => {
      let m = dailyMap.get(date);
      if (!m) {
        m = {};
        dailyMap.set(date, m);
      }
      return m;
    };

    const todayMetrics = ensureDay(data.today_str);
    for (const st of data.today_stats) {
      todayMetrics[st.metric_type] = toStoredMetricPoint(st);
    }

    for (const series of data.trend_data) {
      if (!KNOWN_USER_METRICS.has(series.metric_type)) continue;
      if (!Array.isArray(series.daily_stats)) continue;
      for (const ds of series.daily_stats) {
        if (!ds.date) continue;
        const m = ensureDay(ds.date);
        m[series.metric_type] = {
          rawCur: ds.cur_invalid ? null : parseSafeNumber(ds.cur),
          rawDelta: parseSafeNumber(ds.delta),
          curInvalid: Boolean(ds.cur_invalid),
          deltaInvalid: false,
          valueType: ds.value_type,
        };
      }
    }

    const dailyRecords: DailyUserRecord[] = Array.from(dailyMap.entries()).map(
      ([date, metrics]) => ({
        id: `${accountKey}:${date}`,
        accountKey,
        date,
        metrics,
        updatedAt: now,
      })
    );
    await upsertDailyUserRecords(dailyRecords);

    // Solve subscriber trend series if present
    const subSeries = locateSubscriberSeries(data.trend_data);
    if (subSeries) {
      const { dates, rawValues, validMask, explicitDeltas } =
        extractTrendDatesAndValues(subSeries);
      const solverResult = solveSubscriberWindow({
        dates,
        rawValues,
        validMask,
        explicitDeltas,
        delta30Invalid: subSeries.delta_30_day_invalid,
        source: 'api',
      });
      const win: SubscriberWindowRecord = {
        id: `${accountKey}:${data.today_str}`,
        accountKey,
        endDate: data.today_str,
        dates,
        validMask,
        rawValues,
        source: 'api',
        solverResult,
        updatedAt: now,
      };
      await upsertSubscriberWindow(win);

      const solverLogs = evaluateSolverHealth(solverResult, accountKey);
      if (solverLogs.length > 0) {
        await appendHealthLogs(solverLogs);
        await updateBadge(computeHighestSeverity([...check.logs, ...solverLogs]));
      }
    }

    await saveSettings({
      activeAccountKey: accountKey,
      lastSyncAt: now,
      lastSyncStatus: check.logs.some((l) => l.severity !== 'info') ? 'warning' : 'ok',
    });
    return;
  }

  if (endpointKind === 'get_stage_list') {
    const settings = await getSettings();
    if (settings.focusMode === 'unique_only') return;
    const check = validateStageListEnvelope(payload, accountKey);
    if (check.logs.length > 0) {
      await appendHealthLogs(check.logs);
      await updateBadge(computeHighestSeverity(check.logs));
    }
    if (!check.valid) return;

    const data = (payload as ApiEnvelope<StageListData>).data;
    const stages: StageInfoRecord[] = data.stage_list.map((item) => {
      const stats: Record<string, StoredMetricPoint> = {};
      for (const s of item.today_stats ?? []) {
        stats[s.metric_type] = toStoredMetricPoint(s);
      }
      return {
        id: `${accountKey}:${item.base_info.stage_id}`,
        accountKey,
        stageId: item.base_info.stage_id,
        stageName: item.base_info.stage_name,
        coverUrl: sanitizeAssetUrl(item.base_info.cover_url),
        latestOnlineTime: item.base_info.latest_online_time,
        firstOnlineTime:
          item.base_info.first_online_time ??
          item.base_info.publish_time ??
          item.base_info.create_time,
        gameListStatus: item.base_info.game_list_status,
        latestStats: stats,
        updatedAt: now,
      };
    });
    await upsertStages(stages);
    return;
  }

  if (endpointKind === 'get_stage_detail') {
    const settings = await getSettings();
    if (settings.focusMode === 'unique_only') return;
    const check = validateStageDetailEnvelope(payload, accountKey);
    if (check.logs.length > 0) {
      await appendHealthLogs(check.logs);
      await updateBadge(computeHighestSeverity(check.logs));
    }
    if (!check.valid) return;

    const data = (payload as ApiEnvelope<StageDetailData>).data;
    const info = data.stage_info;
    const latestStats: Record<string, StoredMetricPoint> = {};
    for (const s of data.today_stats ?? []) {
      latestStats[s.metric_type] = toStoredMetricPoint(s);
    }

    const rawDist = data.duration_distribution ?? data.play_duration_distribution;
    const durationDistribution = Array.isArray(rawDist)
      ? rawDist.map((d) => ({
          label: String(d.label ?? d.bucket ?? ''),
          value: parseSafeNumber(d.count ?? d.ratio ?? 0) ?? 0,
        }))
      : undefined;

    await upsertStages([
      {
        id: `${accountKey}:${info.stage_id}`,
        accountKey,
        stageId: info.stage_id,
        stageName: info.stage_name,
        coverUrl: sanitizeAssetUrl(info.cover_url),
        latestOnlineTime: info.latest_online_time,
        firstOnlineTime:
          info.first_online_time ?? info.publish_time ?? info.create_time,
        gameListStatus: info.game_list_status,
        latestTodayStr: data.today_str,
        latestStats,
        durationDistribution,
        updatedAt: now,
      },
    ]);

    const dailyMap = new Map<string, Record<string, StoredMetricPoint>>();
    const ensureDay = (date: string) => {
      let m = dailyMap.get(date);
      if (!m) {
        m = {};
        dailyMap.set(date, m);
      }
      return m;
    };
    const todayM = ensureDay(data.today_str);
    for (const s of data.today_stats ?? []) {
      todayM[s.metric_type] = toStoredMetricPoint(s);
    }
    for (const series of data.trend_data ?? []) {
      if (!Array.isArray(series.daily_stats)) continue;
      for (const ds of series.daily_stats) {
        if (!ds.date) continue;
        const m = ensureDay(ds.date);
        m[series.metric_type] = {
          rawCur: ds.cur_invalid ? null : parseSafeNumber(ds.cur),
          rawDelta: parseSafeNumber(ds.delta),
          curInvalid: Boolean(ds.cur_invalid),
          deltaInvalid: false,
          valueType: ds.value_type,
        };
      }
    }
    const dailyStageRecords: DailyStageRecord[] = Array.from(dailyMap.entries()).map(
      ([date, metrics]) => ({
        id: `${accountKey}:${info.stage_id}:${date}`,
        accountKey,
        stageId: info.stage_id,
        date,
        metrics,
        updatedAt: now,
      })
    );
    await upsertDailyStageRecords(dailyStageRecords);
    return;
  }

  if (endpointKind === 'homepage') {
    const env = payload as Partial<ApiEnvelope<Record<string, unknown>>>;
    if (env?.retcode !== 0 || !env.data || typeof env.data !== 'object') return;
    const existing = await getCreatorLevel(accountKey);
    const parsed = parseHomepageLevelFallback(env.data, accountKey, existing, now);
    if (parsed) await upsertCreatorLevel(parsed);
    return;
  }

  if (endpointKind === 'get_level_detail') {
    const env = payload as Partial<ApiEnvelope<Record<string, unknown>>>;
    if (env?.retcode !== 0 || !env.data || typeof env.data !== 'object') return;
    const record = parseLevelDetailPayload(env.data, accountKey, now);
    await upsertCreatorLevel(record);
  }
}

async function openOrFocusDashboard(route?: string): Promise<void> {
  const settings = await getSettings();
  const defaultRoute = settings.focusMode === 'unique_only' ? '#/subscribers' : '#/overview';
  const resolvedRoute = route || defaultRoute;
  const baseUrl = chrome.runtime.getURL('app.html');
  const targetUrl = `${baseUrl}${resolvedRoute.startsWith('#') ? resolvedRoute : `#${resolvedRoute}`}`;
  const tabs = await chrome.tabs.query({ url: `${baseUrl}*` });
  if (tabs.length > 0 && tabs[0].id !== undefined) {
    await chrome.tabs.update(tabs[0].id, { active: true, url: targetUrl });
    if (tabs[0].windowId !== undefined) {
      await chrome.windows.update(tabs[0].windowId, { focused: true });
    }
  } else {
    await chrome.tabs.create({ url: targetUrl });
  }
}

const REVIEW_SYNC_COOLDOWN_MS = 180_000;
const COOLDOWN_STORAGE_KEY = 'mci_sync_cooldowns_v1';
let lastManualSyncTriggeredAt = 0;
let lastManualSyncSucceededAt = 0;
let lastFullSyncTriggeredAt = 0;
const lastReviewSyncByStage = new Map<string, number>();
let cooldownsLoaded = false;

async function ensureCooldownsLoaded(): Promise<void> {
  if (cooldownsLoaded) return;
  cooldownsLoaded = true;
  try {
    const res = await chrome.storage.local.get(COOLDOWN_STORAGE_KEY);
    const saved = res?.[COOLDOWN_STORAGE_KEY] as
      | {
          lastManualSyncTriggeredAt?: number;
          lastManualSyncSucceededAt?: number;
          lastFullSyncTriggeredAt?: number;
        }
      | undefined;
    if (saved) {
      if (typeof saved.lastManualSyncTriggeredAt === 'number') {
        lastManualSyncTriggeredAt = saved.lastManualSyncTriggeredAt;
      }
      if (typeof saved.lastManualSyncSucceededAt === 'number') {
        lastManualSyncSucceededAt = saved.lastManualSyncSucceededAt;
      }
      if (typeof saved.lastFullSyncTriggeredAt === 'number') {
        lastFullSyncTriggeredAt = saved.lastFullSyncTriggeredAt;
      }
    }
  } catch {
    // ignore storage read failures
  }
}

async function persistCooldowns(): Promise<void> {
  try {
    await chrome.storage.local.set({
      [COOLDOWN_STORAGE_KEY]: {
        lastManualSyncTriggeredAt,
        lastManualSyncSucceededAt,
        lastFullSyncTriggeredAt,
      },
    });
  } catch {
    // ignore storage write failures
  }
}

async function buildKnownAvatarMap(accountKey: string): Promise<Map<string, string>> {
  const snap = await getDashboardSnapshot(accountKey);
  const map = new Map<string, string>();
  for (const acc of snap.accounts) {
    if (acc.uid && acc.avatarUrl) map.set(acc.uid, acc.avatarUrl);
  }
  return map;
}

function computeStoredStatsSig(metrics?: Record<string, StoredMetricPoint>): string {
  if (!metrics) return '';
  return Object.entries(metrics)
    .map(([k, p]) => {
      const cur = p.curInvalid ? 'inv' : String(p.rawCur ?? '');
      const del = p.deltaInvalid ? 'inv' : String(p.rawDelta ?? '');
      return `${k}:${cur}:${del}`;
    })
    .sort()
    .join('|');
}

function sendTabMessagePromise(
  tabId: number,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; error?: string; noChange?: boolean; lastError?: string }> {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(
      tabId,
      payload,
      (resp: { ok: boolean; error?: string; noChange?: boolean } | undefined) => {
        if (chrome.runtime.lastError) {
          resolve({
            ok: false,
            lastError: chrome.runtime.lastError.message || 'Could not establish connection',
          });
          return;
        }
        resolve(resp ?? { ok: false, error: '同步未返回结果' });
      }
    );
  });
}

async function sendPageSyncWithAutoInject(
  tabId: number,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; error?: string; noChange?: boolean }> {
  const first = await sendTabMessagePromise(tabId, payload);
  if (!first.lastError) {
    return first;
  }

  // Reinstall/reload recovery: inject content scripts into already-open Creator Center tab
  try {
    if (chrome.scripting?.executeScript) {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content-main.js'],
        world: 'MAIN',
      });
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content-isolated.js'],
        world: 'ISOLATED',
      });
      await new Promise((r) => setTimeout(r, 180));
      const retry = await sendTabMessagePromise(tabId, payload);
      if (!retry.lastError) {
        return retry;
      }
    }
  } catch {
    // Fall through to user-friendly refresh message
  }

  return {
    ok: false,
    error: '无法连接创作者中心页面，请刷新该页面后重试。',
  };
}

async function triggerActivePageSync(): Promise<{
  ok: boolean;
  error?: string;
  cooldownUntil?: number;
  noChange?: boolean;
}> {
  await ensureCooldownsLoaded();
  const settings = await getSettings();
  const cooldownMs = Math.max(0, (settings.syncCooldownSec ?? 60) * 1000);
  const now = Date.now();
  if (cooldownMs > 0 && lastManualSyncTriggeredAt > 0) {
    const cooldownUntil = lastManualSyncTriggeredAt + cooldownMs;
    const waitSec = Math.ceil((cooldownUntil - now) / 1000);
    if (waitSec > 0) {
      return {
        ok: false,
        cooldownUntil,
        error: `为避免高频请求接口，请在 ${waitSec} 秒后再试。`,
      };
    }
  }
  const tabs = await chrome.tabs.query({
    url: [
      'https://act.mihoyo.com/miliastra_wonderland/developer*',
      'https://act.hoyoverse.com/miliastra_wonderland/developer*',
    ],
  });
  if (tabs.length === 0 || tabs[0].id === undefined) {
    return {
      ok: false,
      error: '未找到已打开的千星奇域创作者中心页面，请先在浏览器中打开并登录创作者中心。',
    };
  }
  const [region = 'cn_gf01', uid = ''] = (settings.activeAccountKey || '').split(':');

  // Build local fingerprints so unchanged snapshots short-circuit quickly
  const snap = await getDashboardSnapshot(settings.activeAccountKey);
  const latestDay = snap.dailyUser[snap.dailyUser.length - 1];
  const knownStageFingerprints: Record<
    string,
    { latestTodayStr?: string; latestOnlineTime?: number; statsSig: string }
  > = {};
  for (const st of snap.stages) {
    knownStageFingerprints[st.stageId] = {
      latestTodayStr: st.latestTodayStr,
      latestOnlineTime: st.latestOnlineTime,
      statsSig: computeStoredStatsSig(st.latestStats),
    };
  }

  const res = await sendPageSyncWithAutoInject(tabs[0].id, {
    type: 'RUN_PAGE_SYNC',
    uid,
    region,
    stageDetailDelayMs: settings.stageDetailDelayMs,
    minimalMode: settings.focusMode === 'unique_only',
    knownUserTodayStr: latestDay?.date,
    knownUserStatsSig: computeStoredStatsSig(latestDay?.metrics),
    knownStageCount: snap.stages.length,
    knownStageFingerprints,
  });

  // Only consume cooldown when sync actually succeeded — never penalize failed attempts
  if (res.ok) {
    const doneAt = Date.now();
    lastManualSyncTriggeredAt = doneAt;
    lastManualSyncSucceededAt = doneAt;
    void persistCooldowns();
  }
  return res;
}

async function handleMessage(msg: RuntimeMessage): Promise<RuntimeResponse> {
  switch (msg.type) {
    case 'CHECK_UPDATES':
      await checkForUpdates(msg.manual === true);
      return { ok: true };

    case 'INGEST_API':
      await handleIngestApi(msg.endpointKind, msg.url, msg.payload);
      return { ok: true };

    case 'INGEST_SVG_FALLBACK': {
      const settings = await getSettings();
      const accountKey = settings.activeAccountKey || 'cn_gf01:default';
      const solved = solveFromSvgPath(msg.pathD, msg.dates);
      if (!solved) return { ok: false, error: 'SVG 路径解析失败' };
      const endDate = msg.dates[msg.dates.length - 1];
      await upsertSubscriberWindow({
        id: `${accountKey}:${endDate}`,
        accountKey,
        endDate,
        dates: solved.dates,
        validMask: solved.validMask,
        rawValues: solved.rawValues,
        source: 'svg',
        solverResult: solved,
        updatedAt: Date.now(),
      });
      return { ok: true };
    }

    case 'GET_LINK_SETTINGS': {
      const { inPageLinkEnabled, locale } = await getSettings();
      return { ok: true, data: { inPageLinkEnabled, locale } };
    }

    case 'GET_STATE': {
      const snap = await getDashboardSnapshot(msg.accountKey);
      return { ok: true, data: snap };
    }

    case 'SET_SETTINGS': {
      const next = await saveSettings(msg.patch);
      return { ok: true, data: next };
    }

    case 'ADD_ANCHOR': {
      await upsertAnchor({
        id: `${msg.accountKey}:${msg.date}`,
        accountKey: msg.accountKey,
        date: msg.date,
        absoluteCount: msg.absoluteCount,
        note: msg.note,
        source: msg.source ?? 'manual',
        createdAt: Date.now(),
      });
      return { ok: true };
    }

    case 'DELETE_ANCHOR': {
      await removeAnchor(msg.anchorId);
      return { ok: true };
    }

    case 'TRIGGER_SYNC': {
      const res = await triggerActivePageSync();
      return res;
    }

    case 'TRIGGER_FULL_SYNC': {
      await ensureCooldownsLoaded();
      const settings = await getSettings();
      const fullCooldownMs = Math.max(0, (settings.fullSyncCooldownSec ?? 300) * 1000);
      const now = Date.now();
      if (fullCooldownMs > 0 && lastFullSyncTriggeredAt > 0) {
        const cooldownUntil = lastFullSyncTriggeredAt + fullCooldownMs;
        const waitSec = Math.ceil((cooldownUntil - now) / 1000);
        if (waitSec > 0) {
          return {
            ok: false,
            cooldownUntil,
            error: `全量同步包含多个作品与评论接口，请在 ${waitSec} 秒后再试。`,
          };
        }
      }

      // Avoid cooldown collision: if basic sync already succeeded recently, proceed straight to reviews & logs
      const basicFreshWindow = Math.max(60_000, (settings.syncCooldownSec ?? 60) * 1000);
      if (now - lastManualSyncSucceededAt > basicFreshWindow) {
        const baseRes = await triggerActivePageSync();
        if (!baseRes.ok) return baseRes;
      }

      const snap = await getDashboardSnapshot();
      const acc = snap.activeAccount;
      if (acc && snap.stages.length > 0) {
        const delayMs = Math.max(800, snap.settings.stageDetailDelayMs || 800);
        const avatarMap = await buildKnownAvatarMap(acc.accountKey);
        for (const st of snap.stages) {
          try {
            const existing = await getStageReviewsBundle(acc.accountKey, st.stageId);
            const { reviews, meta } = await fetchStageReviewsOnDemand(
              acc.accountKey,
              st.stageId,
              acc.region,
              delayMs,
              avatarMap,
              {
                existingReviews: existing.reviews,
                previousMeta: existing.meta,
                mode: 'auto',
                subReplyBudget: 80,
                onCheckpoint: async (partialReviews, partialMeta) => {
                  await upsertStageReviews(partialReviews, partialMeta);
                },
              }
            );
            await upsertStageReviews(reviews, meta);
            lastReviewSyncByStage.set(`${acc.accountKey}:${st.stageId}`, Date.now());
          } catch {
            // Continue syncing remaining stages
          }
          try {
            const log = await fetchStageUpdateLog(acc.accountKey, st.stageId, acc.region);
            await upsertStageUpdateLog(log);
          } catch {
            // Continue
          }
        }
      }
      lastFullSyncTriggeredAt = Date.now();
      void persistCooldowns();
      return { ok: true };
    }

    case 'EXPORT_BACKUP': {
      const version = chrome.runtime.getManifest().version;
      const backup = msg.options
        ? await exportFilteredBackup(version, msg.options)
        : await exportFullBackup(version);
      return { ok: true, data: backup };
    }

    case 'PREVIEW_IMPORT': {
      const preview = await previewBackupImport(msg.rawText);
      return { ok: true, data: preview };
    }

    case 'APPLY_IMPORT': {
      const res = await applyBackupImport(msg.rawText, msg.mode);
      return res;
    }

    case 'CLEAR_ACCOUNT': {
      await clearAccountData(msg.accountKey);
      for (const key of lastReviewSyncByStage.keys()) {
        if (key.startsWith(`${msg.accountKey}:`)) lastReviewSyncByStage.delete(key);
      }
      return { ok: true };
    }

    case 'CLEAR_ALL': {
      await clearAllData();
      lastReviewSyncByStage.clear();
      await updateBadge(null);
      return { ok: true };
    }

    case 'OPEN_DASHBOARD': {
      await openOrFocusDashboard(msg.route);
      return { ok: true };
    }

    case 'GET_STAGE_REVIEWS': {
      const bundle = await getStageReviewsBundle(msg.accountKey, msg.stageId);
      return { ok: true, data: bundle };
    }

    case 'SYNC_STAGE_REVIEWS': {
      const settings = await getSettings();
      const key = `${msg.accountKey}:${msg.stageId}`;
      const now = Date.now();
      if ((settings.syncCooldownSec ?? 60) > 0) {
        const last = lastReviewSyncByStage.get(key) ?? 0;
        if (last > 0) {
          const cooldownUntil = last + REVIEW_SYNC_COOLDOWN_MS;
          const waitSec = Math.ceil((cooldownUntil - now) / 1000);
          if (waitSec > 0) {
            return {
              ok: false,
              cooldownUntil,
              error: `为避免频繁抓取评论接口，请 ${waitSec} 秒后再同步该作品评论。`,
            };
          }
        }
      }
      const avatarMap = await buildKnownAvatarMap(msg.accountKey);
      const existing = await getStageReviewsBundle(msg.accountKey, msg.stageId);
      const { reviews, meta } = await fetchStageReviewsOnDemand(
        msg.accountKey,
        msg.stageId,
        msg.region,
        Math.max(500, settings.stageDetailDelayMs || 600),
        avatarMap,
        {
          existingReviews: existing.reviews,
          previousMeta: existing.meta,
          mode: msg.forceFull ? 'full' : 'auto',
          subReplyBudget: msg.forceFull ? 300 : 200,
          onCheckpoint: async (partialReviews, partialMeta) => {
            await upsertStageReviews(partialReviews, partialMeta);
          },
        }
      );
      lastReviewSyncByStage.set(key, Date.now());
      await upsertStageReviews(reviews, meta);
      const bundle = await getStageReviewsBundle(msg.accountKey, msg.stageId);
      return { ok: true, data: bundle, noChange: Boolean(meta.noChange) };
    }

    case 'GET_STAGE_BOOKMARKS': {
      const list = await getStageReviewBookmarks(msg.accountKey, msg.stageId);
      return { ok: true, data: list };
    }

    case 'GET_ACCOUNT_PENDING_BOOKMARKS': {
      const list = await getAccountPendingBookmarks(msg.accountKey);
      return { ok: true, data: list };
    }

    case 'SET_REVIEW_BOOKMARK': {
      await upsertReviewBookmark(msg.bookmark);
      return { ok: true };
    }

    case 'DELETE_REVIEW_BOOKMARK': {
      await deleteReviewBookmark(msg.bookmarkId);
      return { ok: true };
    }

    case 'FETCH_FLOOR_SUB_REPLIES': {
      const settings = await getSettings();
      const subs = await fetchSubRepliesForFloor(
        msg.stageId,
        msg.region,
        msg.parentReplyId,
        Math.max(500, settings.stageDetailDelayMs || 600)
      );
      const avatarMap = await buildKnownAvatarMap(msg.accountKey);
      const existingBundle = await getStageReviewsBundle(msg.accountKey, msg.stageId);
      for (const r of existingBundle.reviews) {
        if (r.uid && r.avatarUrl) avatarMap.set(r.uid, r.avatarUrl);
      }
      const hydrated = subs.map((s) => ({
        ...s,
        avatarUrl: s.avatarUrl || avatarMap.get(s.uid),
      }));
      if (hydrated.length > 0) {
        await updateReviewSubs(msg.reviewId, hydrated);
      }
      return { ok: true, data: hydrated };
    }

    case 'GET_STAGE_UPDATE_LOG': {
      const log = await getStageUpdateLog(msg.accountKey, msg.stageId);
      return { ok: true, data: log };
    }

    case 'SYNC_STAGE_UPDATE_LOG': {
      const log = await fetchStageUpdateLog(msg.accountKey, msg.stageId, msg.region);
      await upsertStageUpdateLog(log);
      return { ok: true, data: log };
    }

    default:
      return { ok: false, error: '未知消息类型' };
  }
}

chrome.runtime.onMessage.addListener((msg: RuntimeMessage, sender, sendResponse) => {
  // Web content scripts only need ingestion, link preferences and dashboard navigation.
  if (sender.url?.startsWith('https://') &&
      !['INGEST_API', 'GET_LINK_SETTINGS', 'OPEN_DASHBOARD'].includes(msg.type)) {
    sendResponse({ ok: false });
    return false;
  }
  handleMessage(msg)
    .then((resp) => sendResponse(resp))
    .catch((err) => {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : '后台处理异常',
      });
    });
  return true;
});
