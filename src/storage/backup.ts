import { getStageMetricLabel, getUserMetricLabel, t, type ResolvedLocale } from '../i18n';
import { PROJECT_META } from '../core/projectMeta';
import { formatMetricPoint, STAGE_METRIC_LABELS, USER_METRIC_LABELS } from '../core/precision';
import type {
  AccountProfile,
  BackupEnvelopeV1,
  BackupPayloadData,
  CreatorLevelRecord,
  DailyStageRecord,
  DailyUserRecord,
  FullBackupExportOptions,
  HealthLogEntry,
  ImportMode,
  ImportPreviewDiff,
  ReviewBookmarkRecord,
  ReviewSyncMetaRecord,
  StageInfoRecord,
  StageReviewRecord,
  StageUpdateLogRecord,
  SubscriberAnchor,
  SubscriberWindowRecord,
} from '../core/types';
import {
  clearAllData,
  getAllFromStore,
  getSettings,
  prepareImportRollback,
  saveSettings,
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
  appendHealthLogs,
} from './db';

export async function computeSha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const DEFAULT_FULL_BACKUP_OPTIONS: FullBackupExportOptions = {
  includeAccountsAndDaily: true,
  includeSubscribers: true,
  includeStages: true,
  includeReviews: true,
  includeCreatorLevels: true,
  includeUpdateLogs: true,
  includeSettings: true,
  includeHealthLogs: true,
};

export async function exportFullBackup(appVersion: string = PROJECT_META.version): Promise<BackupEnvelopeV1> {
  return exportFilteredBackup(appVersion, DEFAULT_FULL_BACKUP_OPTIONS);
}

export async function exportFilteredBackup(
  appVersion: string = PROJECT_META.version,
  options: FullBackupExportOptions = DEFAULT_FULL_BACKUP_OPTIONS
): Promise<BackupEnvelopeV1> {
  const [
    accounts,
    dailyUser,
    stages,
    dailyStage,
    subscriberWindows,
    anchors,
    healthLogs,
    stageReviews,
    reviewSyncMeta,
    reviewBookmarks,
    creatorLevels,
    stageUpdateLogs,
    settings,
  ] = await Promise.all([
    options.includeAccountsAndDaily
      ? getAllFromStore<AccountProfile>('accounts')
      : Promise.resolve<AccountProfile[]>([]),
    options.includeAccountsAndDaily
      ? getAllFromStore<DailyUserRecord>('dailyUser')
      : Promise.resolve<DailyUserRecord[]>([]),
    options.includeStages
      ? getAllFromStore<StageInfoRecord>('stages')
      : Promise.resolve<StageInfoRecord[]>([]),
    options.includeStages
      ? getAllFromStore<DailyStageRecord>('dailyStage')
      : Promise.resolve<DailyStageRecord[]>([]),
    options.includeSubscribers
      ? getAllFromStore<SubscriberWindowRecord>('subscriberWindows')
      : Promise.resolve<SubscriberWindowRecord[]>([]),
    options.includeSubscribers
      ? getAllFromStore<SubscriberAnchor>('anchors')
      : Promise.resolve<SubscriberAnchor[]>([]),
    options.includeHealthLogs
      ? getAllFromStore<HealthLogEntry>('healthLogs')
      : Promise.resolve<HealthLogEntry[]>([]),
    options.includeReviews
      ? getAllFromStore<StageReviewRecord>('stageReviews')
      : Promise.resolve<StageReviewRecord[]>([]),
    options.includeReviews
      ? getAllFromStore<ReviewSyncMetaRecord>('reviewSyncMeta')
      : Promise.resolve<ReviewSyncMetaRecord[]>([]),
    options.includeReviews
      ? getAllFromStore<ReviewBookmarkRecord>('reviewBookmarks')
      : Promise.resolve<ReviewBookmarkRecord[]>([]),
    options.includeCreatorLevels
      ? getAllFromStore<CreatorLevelRecord>('creatorLevels')
      : Promise.resolve<CreatorLevelRecord[]>([]),
    options.includeUpdateLogs
      ? getAllFromStore<StageUpdateLogRecord>('stageUpdateLogs')
      : Promise.resolve<StageUpdateLogRecord[]>([]),
    getSettings(),
  ]);

  const payload: BackupPayloadData = {
    accounts,
    dailyUser,
    stages,
    dailyStage,
    subscriberWindows,
    anchors,
    healthLogs,
    stageReviews,
    reviewSyncMeta,
    reviewBookmarks,
    creatorLevels,
    stageUpdateLogs,
    settings: options.includeSettings
      ? {
          theme: settings.theme,
          locale: settings.locale,
          inPageLinkEnabled: settings.inPageLinkEnabled,
          stageDetailDelayMs: settings.stageDetailDelayMs,
          showReviewerIp: settings.showReviewerIp,
          showReviewerAvatar: settings.showReviewerAvatar,
          tierAccentEnabled: settings.tierAccentEnabled,
          focusMode: settings.focusMode,
          showDailyDeltaBars: settings.showDailyDeltaBars,
          showVersionBands: settings.showVersionBands,
          fontPreset: settings.fontPreset,
          customFontFamily: settings.customFontFamily,
          customFontName: settings.customFontName,
          fontSizePx: settings.fontSizePx,
          syncCooldownSec: settings.syncCooldownSec,
          fullSyncCooldownSec: settings.fullSyncCooldownSec,
          hasEverPinnedStage: settings.hasEverPinnedStage,
          hasSeenFullModeTip: settings.hasSeenFullModeTip,
          pinnedSidebarStages: options.includeAccountsAndDaily && options.includeStages
            ? settings.pinnedSidebarStages
            : undefined,
        }
      : undefined,
  };

  const checksumSha256 = await computeSha256Hex(JSON.stringify(payload));
  return {
    schema: 'miliastra-creator-insights-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    appVersion,
    checksumSha256,
    payload,
  };
}

function isRecordArray(val: unknown, key = 'id'): boolean {
  return Array.isArray(val) && val.every(
    (row) => typeof row?.[key] === 'string' && row[key].length > 0
  );
}

export async function previewBackupImport(rawText: string): Promise<ImportPreviewDiff> {
  const emptyCounts = {
    accounts: { incoming: 0, newItems: 0, updatedItems: 0 },
    dailyUser: { incoming: 0, newItems: 0, updatedItems: 0 },
    stages: { incoming: 0, newItems: 0, updatedItems: 0 },
    dailyStage: { incoming: 0, newItems: 0, updatedItems: 0 },
    subscriberWindows: { incoming: 0, newItems: 0, updatedItems: 0 },
    anchors: { incoming: 0, newItems: 0, updatedItems: 0 },
    stageReviews: { incoming: 0, newItems: 0, updatedItems: 0 },
  };

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      valid: false,
      checksumValid: false,
      error: '文件内容不是有效的 JSON 格式。',
      counts: emptyCounts,
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      valid: false,
      checksumValid: false,
      error: '备份文件结构无效。',
      counts: emptyCounts,
    };
  }

  const env = parsed as Partial<BackupEnvelopeV1>;
  if (env.schema !== 'miliastra-creator-insights-backup' || env.version !== 1 || !env.payload) {
    return {
      valid: false,
      checksumValid: false,
      error: '不支持的备份文件格式或版本号。',
      counts: emptyCounts,
    };
  }

  const p = env.payload;
  if (
    !isRecordArray(p.accounts, 'accountKey') ||
    !isRecordArray(p.dailyUser) ||
    !isRecordArray(p.stages) ||
    !isRecordArray(p.dailyStage) ||
    !isRecordArray(p.subscriberWindows) ||
    !isRecordArray(p.anchors) ||
    [p.healthLogs, p.stageReviews, p.reviewSyncMeta, p.reviewBookmarks, p.stageUpdateLogs]
      .some((rows) => rows !== undefined && !isRecordArray(rows)) ||
    (p.creatorLevels !== undefined && !isRecordArray(p.creatorLevels, 'accountKey')) ||
    (p.settings !== undefined && (!p.settings || typeof p.settings !== 'object' || Array.isArray(p.settings))) ||
    (p.settings?.pinnedSidebarStages !== undefined && (
      !isRecordArray(p.settings.pinnedSidebarStages, 'accountKey') ||
      !isRecordArray(p.settings.pinnedSidebarStages, 'stageId') ||
      !p.settings.pinnedSidebarStages.every((pin) => Number.isFinite(pin.order))
    ))
  ) {
    return {
      valid: false,
      checksumValid: false,
      error: '备份载荷缺少必需的数据表。',
      counts: emptyCounts,
    };
  }

  const actualHash = await computeSha256Hex(JSON.stringify(p));
  const checksumValid = actualHash === env.checksumSha256;
  if (!checksumValid) {
    return {
      valid: false,
      checksumValid: false,
      error: 'SHA-256 校验失败：备份文件可能已损坏或被外部修改。',
      counts: emptyCounts,
    };
  }

  const [exAccounts, exDailyUser, exStages, exDailyStage, exWindows, exAnchors, exReviews] =
    await Promise.all([
      getAllFromStore<AccountProfile>('accounts'),
      getAllFromStore<DailyUserRecord>('dailyUser'),
      getAllFromStore<StageInfoRecord>('stages'),
      getAllFromStore<DailyStageRecord>('dailyStage'),
      getAllFromStore<SubscriberWindowRecord>('subscriberWindows'),
      getAllFromStore<SubscriberAnchor>('anchors'),
      getAllFromStore<StageReviewRecord>('stageReviews'),
    ]);

  const countDiff = <T>(
    incoming: T[],
    existing: T[],
    keyFn: (item: T) => string
  ) => {
    const existingKeys = new Set(existing.map(keyFn));
    let newItems = 0;
    let updatedItems = 0;
    for (const item of incoming) {
      if (existingKeys.has(keyFn(item))) updatedItems += 1;
      else newItems += 1;
    }
    return { incoming: incoming.length, newItems, updatedItems };
  };

  const existingAccountKeys = new Set(exAccounts.map((x) => x.accountKey));
  const existingDailyUserKeys = new Set(exDailyUser.map((x) => x.id));
  const existingStageKeys = new Set(exStages.map((x) => x.id));
  const existingAnchorKeys = new Set(exAnchors.map((x) => x.id));

  const newAccounts = p.accounts
    .filter((a) => !existingAccountKeys.has(a.accountKey))
    .map((a) => `${a.nickname || a.uid} (${a.region})`);
  const newDailyDates = p.dailyUser
    .filter((d) => !existingDailyUserKeys.has(d.id))
    .map((d) => d.date)
    .sort();
  const newCreatorDateRange =
    newDailyDates.length > 0
      ? newDailyDates.length === 1
        ? newDailyDates[0]
        : `${newDailyDates[0]} ~ ${newDailyDates[newDailyDates.length - 1]}`
      : null;
  const newStages = p.stages
    .filter((s) => !existingStageKeys.has(s.id))
    .map((s) => ({ stageId: s.stageId, stageName: s.stageName }));
  const newAnchorDates = p.anchors
    .filter((a) => !existingAnchorKeys.has(a.id))
    .map((a) => `${a.date} (${a.absoluteCount})`);

  return {
    valid: true,
    checksumValid: true,
    exportedAt: env.exportedAt,
    counts: {
      accounts: countDiff(p.accounts, exAccounts, (x) => x.accountKey),
      dailyUser: countDiff(p.dailyUser, exDailyUser, (x) => x.id),
      stages: countDiff(p.stages, exStages, (x) => x.id),
      dailyStage: countDiff(p.dailyStage, exDailyStage, (x) => x.id),
      subscriberWindows: countDiff(p.subscriberWindows, exWindows, (x) => x.id),
      anchors: countDiff(p.anchors, exAnchors, (x) => x.id),
      stageReviews: countDiff(p.stageReviews ?? [], exReviews, (x) => x.id),
    },
    details: {
      newAccounts,
      newCreatorDateRange,
      newStages,
      newAnchorDates,
    },
  };
}

export async function applyBackupImport(
  rawText: string,
  mode: ImportMode
): Promise<{ ok: boolean; error?: string; rollbackFailed?: boolean }> {
  const preview = await previewBackupImport(rawText);
  if (!preview.valid || !preview.checksumValid) {
    return { ok: false, error: preview.error ?? '备份校验未通过。' };
  }

  const env = JSON.parse(rawText) as BackupEnvelopeV1;
  const p = env.payload;

  // Snapshot current state for rollback if replace/merge fails
  const rollback = await prepareImportRollback();

  try {
    if (mode === 'replace') {
      await clearAllData();
    }

    for (const acc of p.accounts) {
      await upsertAccount(acc);
    }
    await upsertDailyUserRecords(p.dailyUser);
    await upsertStages(p.stages);
    await upsertDailyStageRecords(p.dailyStage);
    for (const w of p.subscriberWindows) {
      await upsertSubscriberWindow(w);
    }
    for (const a of p.anchors) {
      await upsertAnchor(a);
    }
    if (Array.isArray(p.healthLogs) && p.healthLogs.length > 0) {
      await appendHealthLogs(p.healthLogs);
    }
    if (Array.isArray(p.stageReviews) && Array.isArray(p.reviewSyncMeta)) {
      for (const meta of p.reviewSyncMeta) {
        const matched = p.stageReviews.filter(
          (r) => r.accountKey === meta.accountKey && r.stageId === meta.stageId
        );
        await upsertStageReviews(matched, meta);
      }
    }
    if (Array.isArray(p.creatorLevels)) {
      for (const lvl of p.creatorLevels) {
        await upsertCreatorLevel(lvl);
      }
    }
    if (Array.isArray(p.stageUpdateLogs)) {
      for (const ul of p.stageUpdateLogs) {
        await upsertStageUpdateLog(ul);
      }
    }
    if (Array.isArray(p.reviewBookmarks)) {
      for (const bm of p.reviewBookmarks) {
        await upsertReviewBookmark(bm);
      }
    }
    if (p.settings) {
      await saveSettings({
        theme: p.settings.theme,
        locale: p.settings.locale,
        inPageLinkEnabled: p.settings.inPageLinkEnabled,
        stageDetailDelayMs: p.settings.stageDetailDelayMs,
        showReviewerIp: p.settings.showReviewerIp,
        showReviewerAvatar: p.settings.showReviewerAvatar,
        tierAccentEnabled: p.settings.tierAccentEnabled,
        focusMode: p.settings.focusMode,
        showDailyDeltaBars: p.settings.showDailyDeltaBars,
        showVersionBands: p.settings.showVersionBands,
        fontPreset: p.settings.fontPreset,
        customFontFamily: p.settings.customFontFamily,
        customFontName: p.settings.customFontName,
        fontSizePx: p.settings.fontSizePx,
        syncCooldownSec: p.settings.syncCooldownSec,
        fullSyncCooldownSec: p.settings.fullSyncCooldownSec,
        hasEverPinnedStage: p.settings.hasEverPinnedStage,
        hasSeenFullModeTip: p.settings.hasSeenFullModeTip,
        ...(p.settings.pinnedSidebarStages !== undefined
          ? { pinnedSidebarStages: p.settings.pinnedSidebarStages }
          : {}),
      });
    }
    return { ok: true };
  } catch (err) {
    try {
      await rollback();
    } catch {
      return { ok: false, rollbackFailed: true, error: '导入失败，无法恢复全部原始数据。请检查浏览器存储空间和本地备份。' };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : '导入过程中发生未知异常，已尝试回滚。',
    };
  }
}

function escapeCsvCell(val: string | number | null | undefined): string {
  let s = val === null || val === undefined ? '' : String(val);
  // Neutralize spreadsheet formula injection while keeping pure signed numbers intact
  if (/^[=+\-@\t\r]/.test(s) && !/^[+-]?\d+(\.\d+)?%?$/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildUserMetricsCsv(
  dailyUser: DailyUserRecord[],
  subscriberAbsoluteMap: Map<string, { abs: number | null; delta: number | null }>,
  locale: ResolvedLocale = 'zh-CN'
): string {
  const metricKeys = Object.keys(USER_METRIC_LABELS);
  const headers = [
    t(locale, 'subDailyDate'),
    ...metricKeys.map((k) => getUserMetricLabel(k, locale)),
    t(locale, 'subscriberTitle'),
    t(locale, 'subDailyDelta'),
  ];
  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const row of dailyUser) {
    const sub = subscriberAbsoluteMap.get(row.date);
    const cells: Array<string | number | null> = [
      row.date,
      ...metricKeys.map((k) => {
        const fmt = formatMetricPoint(row.metrics[k]);
        return fmt.isInvalid ? '' : fmt.exactDisplay;
      }),
      sub?.abs ?? '',
      sub?.delta ?? '',
    ];
    rows.push(cells.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${rows.join('\r\n')}`;
}

export function buildStageMetricsCsv(
  stages: StageInfoRecord[],
  dailyStage: DailyStageRecord[],
  selectedStageIds?: string[],
  locale: ResolvedLocale = 'zh-CN'
): string {
  const selectedSet = selectedStageIds ? new Set(selectedStageIds) : null;
  const stageNameMap = new Map(stages.map((s) => [s.stageId, s.stageName]));
  const metricKeys = Object.keys(STAGE_METRIC_LABELS);
  const headers = [
    t(locale, 'subDailyDate'), t(locale, 'colStageId'), t(locale, 'colStage'),
    ...metricKeys.map((k) => getStageMetricLabel(k, locale)),
  ];
  const rows: string[] = [headers.map(escapeCsvCell).join(',')];

  for (const row of dailyStage) {
    if (selectedSet && !selectedSet.has(row.stageId)) continue;
    const cells: Array<string | number | null> = [
      row.date,
      row.stageId,
      stageNameMap.get(row.stageId) ?? row.stageId,
      ...metricKeys.map((k) => {
        const fmt = formatMetricPoint(row.metrics[k]);
        return fmt.isInvalid ? '' : fmt.exactDisplay;
      }),
    ];
    rows.push(cells.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${rows.join('\r\n')}`;
}
