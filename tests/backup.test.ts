import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyBackupImport,
  buildStageMetricsCsv,
  buildUserMetricsCsv,
  computeSha256Hex,
  DEFAULT_FULL_BACKUP_OPTIONS,
  exportFilteredBackup,
  exportFullBackup,
  previewBackupImport,
} from '../src/storage/backup';
import {
  clearAccountData,
  clearAllData,
  getCustomFont,
  getDashboardSnapshot,
  getSettings,
  getStageReviewBookmarks,
  prepareImportRollback,
  saveCustomFont,
  saveSettings,
  upsertAccount,
  upsertDailyStageRecords,
  upsertDailyUserRecords,
  upsertReviewBookmark,
  upsertStages,
} from '../src/storage/db';

describe('backup and restore', () => {
  beforeEach(async () => {
    await clearAllData();
    await saveSettings({ focusMode: 'unique_only' });
  });

  it('removes pins and the account selection without deleting other accounts’ pins', async () => {
    const first = { accountKey: 'cn_gf01:demo1', stageId: 'stage1', order: 0 };
    const second = { accountKey: 'cn_gf01:demo2', stageId: 'stage2', order: 0 };
    await saveSettings({ activeAccountKey: first.accountKey, pinnedSidebarStages: [first, second] });
    await clearAccountData(first.accountKey);
    expect((await getSettings()).activeAccountKey).toBeNull();
    expect((await getSettings()).pinnedSidebarStages).toEqual([second]);
    expect(JSON.stringify(await exportFullBackup())).not.toContain(first.accountKey);
    await clearAllData();
    expect((await getSettings()).pinnedSidebarStages).toEqual([]);
    expect(JSON.stringify(await exportFullBackup())).not.toContain(second.accountKey);
  });

  it('excludes identifying pins from partial exports and preserves them on merge', async () => {
    const pin = { accountKey: 'os_usa:demo', stageId: 'demo-stage', order: 0 };
    await saveSettings({ pinnedSidebarStages: [pin], hasSeenFullModeTip: true });
    const full = await exportFullBackup();
    expect(full.payload.settings?.pinnedSidebarStages).toEqual([pin]);
    expect(full.payload.settings?.hasSeenFullModeTip).toBe(true);
    for (const option of ['includeAccountsAndDaily', 'includeStages']) {
      const filtered = await exportFilteredBackup('2.2.0', {
        ...DEFAULT_FULL_BACKUP_OPTIONS, [option]: false,
      });
      const raw = JSON.stringify(filtered);
      expect(raw).not.toContain(pin.accountKey);
      expect(raw).not.toContain(pin.stageId);
      expect((await applyBackupImport(raw, 'merge')).ok).toBe(true);
      expect((await getSettings()).pinnedSidebarStages).toEqual([pin]);
    }
  });

  it('rejects malformed rows before clearing data even with a matching checksum', async () => {
    await saveSettings({ activeAccountKey: 'cn_gf01:demo' });
    const backup = await exportFullBackup();
    Object.assign(backup.payload, { reviewBookmarks: [null] });
    backup.checksumSha256 = await computeSha256Hex(JSON.stringify(backup.payload));
    expect((await applyBackupImport(JSON.stringify(backup), 'replace')).ok).toBe(false);
    expect((await getSettings()).activeAccountKey).toBe('cn_gf01:demo');
  });

  it('rolls back local-only settings and font bytes omitted from JSON backups', async () => {
    const font = {
      id: 'active' as const, fileName: 'demo.woff', mimeType: 'font/woff',
      data: new Uint8Array([1, 2, 3]).buffer, updatedAt: 1,
    };
    await saveCustomFont(font);
    await saveSettings({ activeAccountKey: 'cn_gf01:demo', customFontName: font.fileName });
    const restore = await prepareImportRollback();
    await clearAllData();
    expect(await getCustomFont()).toBeNull();
    await restore();
    expect(await getCustomFont()).toEqual(font);
    expect((await getSettings()).activeAccountKey).toBe('cn_gf01:demo');
    expect((await getSettings()).customFontName).toBe(font.fileName);
  });

  it('uses the selected language for the CSV columns', () => {
    const user = buildUserMetricsCsv([], new Map(), 'en');
    const stages = buildStageMetricsCsv([], [], undefined, 'en');
    expect(user).toMatch(/^\uFEFFDate,.*Estimated Subscribers,Daily Delta$/);
    expect(stages).toMatch(/^\uFEFFDate,Stage ID,Stage,/);
    expect(user + stages).not.toMatch(/[\u4e00-\u9fff]|METRIC_/);
  });

  it('exports SHA-256 verified JSON and roundtrips merge/replace imports', async () => {
    const accountKey = 'cn_gf01:100000001';
    await upsertAccount({
      accountKey,
      uid: '100000001',
      region: 'cn_gf01',
      regionName: '天空岛',
      nickname: '示例创作者',
      updatedAt: 1000,
    });
    await upsertDailyUserRecords([
      {
        id: `${accountKey}:2026-06-01`,
        accountKey,
        date: '2026-06-01',
        metrics: {
          METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL: {
            rawCur: 1200,
            rawDelta: 45,
            curInvalid: false,
            deltaInvalid: false,
            valueType: 'METRIC_VALUE_TYPE_NORMAL',
          },
        },
        updatedAt: 1000,
      },
    ]);
    await upsertStages([
      {
        id: `${accountKey}:90000000001`,
        accountKey,
        stageId: '90000000001',
        stageName: '示例奇域 A',
        latestStats: {},
        updatedAt: 1000,
      },
    ]);
    await upsertDailyStageRecords([
      {
        id: `${accountKey}:90000000001:2026-06-01`,
        accountKey,
        stageId: '90000000001',
        date: '2026-06-01',
        metrics: {},
        updatedAt: 1000,
      },
    ]);
    await upsertReviewBookmark({
      id: `${accountKey}:90000000001:reply_1`,
      accountKey,
      stageId: '90000000001',
      replyId: 'reply_1',
      status: 'todo',
      note: 'Check collision on level 2',
      createdAt: 1000,
      updatedAt: 1000,
    });

    const backup = await exportFullBackup('1.0.0');
    const raw = JSON.stringify(backup);

    await clearAllData();
    const preview = await previewBackupImport(raw);
    expect(preview.valid).toBe(true);
    expect(preview.checksumValid).toBe(true);
    expect(preview.counts.accounts.newItems).toBe(1);
    expect(preview.counts.dailyUser.newItems).toBe(1);
    expect(preview.details?.newAccounts.length).toBe(1);
    expect(preview.details?.newStages[0].stageName).toBe('示例奇域 A');
    expect(preview.details?.newCreatorDateRange).toBe('2026-06-01');

    const applied = await applyBackupImport(raw, 'replace');
    expect(applied.ok).toBe(true);

    const minimalSnap = await getDashboardSnapshot(accountKey);
    expect(minimalSnap.accounts.length).toBe(1);
    expect(minimalSnap.dailyUser.length).toBe(1);
    expect(minimalSnap.stages.length).toBe(0);

    await saveSettings({ focusMode: 'full' });
    const snap = await getDashboardSnapshot(accountKey);
    expect(snap.accounts.length).toBe(1);
    expect(snap.dailyUser.length).toBe(1);
    expect(snap.stages[0].stageName).toBe('示例奇域 A');
    expect(snap.settings.fontSizePx).toBe(13);
    expect(snap.settings.syncCooldownSec).toBe(60);
    expect(snap.settings.fullSyncCooldownSec).toBe(300);

    const bookmarks = await getStageReviewBookmarks(accountKey, '90000000001');
    expect(bookmarks).toHaveLength(1);
    expect(bookmarks[0].status).toBe('todo');
    expect(bookmarks[0].note).toBe('Check collision on level 2');

    // Tampered checksum should be rejected
    const tampered = raw.replace('示例奇域 A', '篡改名称');
    const badPreview = await previewBackupImport(tampered);
    expect(badPreview.valid).toBe(false);
    expect(badPreview.checksumValid).toBe(false);

    // CSV builders include UTF-8 BOM and support selectedStageIds filtering
    const userCsv = buildUserMetricsCsv(snap.dailyUser, new Map());
    expect(userCsv.startsWith('\uFEFF日期,')).toBe(true);
    const stageCsv = buildStageMetricsCsv(snap.stages, snap.dailyStage, ['90000000001']);
    expect(stageCsv).toContain('示例奇域 A');
    const emptyStageCsv = buildStageMetricsCsv(snap.stages, snap.dailyStage, ['99999999999']);
    expect(emptyStageCsv).not.toContain('示例奇域 A');

    // Filtered export respects selected scopes while preserving valid SHA-256 checksum
    const filtered = await exportFilteredBackup('1.0.0', {
      ...DEFAULT_FULL_BACKUP_OPTIONS,
      includeStages: false,
      includeReviews: false,
    });
    expect(filtered.payload.stages).toHaveLength(0);
    expect(filtered.payload.accounts).toHaveLength(1);
    const filteredPreview = await previewBackupImport(JSON.stringify(filtered));
    expect(filteredPreview.valid).toBe(true);
    expect(filteredPreview.checksumValid).toBe(true);
  });
});
