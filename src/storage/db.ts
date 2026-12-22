import { detectTemplateContents } from '../core/reviewsClient';
import { stitchSubscriberHistory } from '../core/subscriberSolver';
import type {
  AccountProfile,
  CreatorLevelRecord,
  CustomFontRecord,
  DailyStageRecord,
  DailyUserRecord,
  DashboardSnapshot,
  ExtensionSettings,
  HealthLogEntry,
  PendingBookmarkDetail,
  ReviewBookmarkRecord,
  ReviewSyncMetaRecord,
  StageInfoRecord,
  StageReviewRecord,
  StageReviewsBundle,
  StageSubReply,
  StageUpdateLogRecord,
  SubscriberAnchor,
  SubscriberWindowRecord,
} from '../core/types';

const DB_NAME = 'MiliastraInsightsDB';
const DB_VERSION = 5;
const SETTINGS_KEY = 'mci_settings_v1';

const DEFAULT_SETTINGS: ExtensionSettings = {
  theme: 'system',
  locale: 'auto',
  activeAccountKey: null,
  inPageLinkEnabled: true,
  stageDetailDelayMs: 600,
  showReviewerIp: false,
  showReviewerAvatar: false,
  tierAccentEnabled: true,
  focusMode: 'unique_only',
  showDailyDeltaBars: false,
  showVersionBands: false,
  fontPreset: 'system',
  customFontFamily: '',
  customFontName: '',
  fontSizePx: 13,
  syncCooldownSec: 60,
  fullSyncCooldownSec: 300,
  hasEverPinnedStage: false,
  hasSeenFullModeTip: false,
  pinnedSidebarStages: [],
  lastSyncAt: null,
  lastSyncStatus: 'idle',
  badgeSeverity: null,
};

const STORE_NAMES = [
  'accounts',
  'dailyUser',
  'stages',
  'dailyStage',
  'subscriberWindows',
  'anchors',
  'healthLogs',
  'stageReviews',
  'reviewSyncMeta',
  'reviewBookmarks',
  'creatorLevels',
  'stageUpdateLogs',
  'customFonts',
] as const;

type StoreName = (typeof STORE_NAMES)[number];

let memorySettingsFallback: ExtensionSettings = { ...DEFAULT_SETTINGS };

function openDb(retried = false): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('accounts')) {
        db.createObjectStore('accounts', { keyPath: 'accountKey' });
      }
      if (!db.objectStoreNames.contains('dailyUser')) {
        const s = db.createObjectStore('dailyUser', { keyPath: 'id' });
        s.createIndex('byAccount', 'accountKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('stages')) {
        const s = db.createObjectStore('stages', { keyPath: 'id' });
        s.createIndex('byAccount', 'accountKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('dailyStage')) {
        const s = db.createObjectStore('dailyStage', { keyPath: 'id' });
        s.createIndex('byAccount', 'accountKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('subscriberWindows')) {
        const s = db.createObjectStore('subscriberWindows', { keyPath: 'id' });
        s.createIndex('byAccount', 'accountKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('anchors')) {
        const s = db.createObjectStore('anchors', { keyPath: 'id' });
        s.createIndex('byAccount', 'accountKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('healthLogs')) {
        const s = db.createObjectStore('healthLogs', { keyPath: 'id' });
        s.createIndex('byAccount', 'accountKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('stageReviews')) {
        const s = db.createObjectStore('stageReviews', { keyPath: 'id' });
        s.createIndex('byAccount', 'accountKey', { unique: false });
        s.createIndex('byStage', ['accountKey', 'stageId'], { unique: false });
      }
      if (!db.objectStoreNames.contains('reviewSyncMeta')) {
        const s = db.createObjectStore('reviewSyncMeta', { keyPath: 'id' });
        s.createIndex('byAccount', 'accountKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('creatorLevels')) {
        db.createObjectStore('creatorLevels', { keyPath: 'accountKey' });
      }
      if (!db.objectStoreNames.contains('stageUpdateLogs')) {
        const s = db.createObjectStore('stageUpdateLogs', { keyPath: 'id' });
        s.createIndex('byAccount', 'accountKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('customFonts')) {
        db.createObjectStore('customFonts', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('reviewBookmarks')) {
        const s = db.createObjectStore('reviewBookmarks', { keyPath: 'id' });
        s.createIndex('byAccount', 'accountKey', { unique: false });
        s.createIndex('byStage', ['accountKey', 'stageId'], { unique: false });
      }
    };
    req.onblocked = () => {
      if (!retried) {
        setTimeout(() => {
          openDb(true).then(resolve, reject);
        }, 250);
      } else {
        reject(new Error('IndexedDB upgrade blocked by another tab'));
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

function txPromise<T>(
  db: IDBDatabase,
  stores: StoreName | StoreName[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => Promise<T> | T
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let result: T;
    let fnError: unknown = null;

    Promise.resolve()
      .then(() => fn(tx))
      .then((res) => {
        result = res;
      })
      .catch((err) => {
        fnError = err;
        try {
          tx.abort();
        } catch {
          // ignore
        }
      });

    tx.oncomplete = () => {
      if (fnError !== null) reject(fnError);
      else resolve(result);
    };
    tx.onerror = () => reject(fnError ?? tx.error);
    tx.onabort = () => reject(fnError ?? tx.error ?? new Error('Transaction aborted'));
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getSettings(): Promise<ExtensionSettings> {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    const data = await chrome.storage.local.get(SETTINGS_KEY);
    return { ...DEFAULT_SETTINGS, ...(data[SETTINGS_KEY] ?? {}) };
  }
  return { ...memorySettingsFallback };
}

export async function saveSettings(
  patch: Partial<ExtensionSettings>
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next: ExtensionSettings = { ...current, ...patch };
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  } else {
    memorySettingsFallback = next;
  }
  return next;
}

export async function getAllFromStore<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDb();
  try {
    return await txPromise(db, storeName, 'readonly', (tx) =>
      reqToPromise(tx.objectStore(storeName).getAll() as IDBRequest<T[]>)
    );
  } finally {
    db.close();
  }
}

export async function getByAccountFromStore<T>(
  storeName: Exclude<StoreName, 'accounts'>,
  accountKey: string
): Promise<T[]> {
  const db = await openDb();
  try {
    return await txPromise(db, storeName, 'readonly', (tx) =>
      reqToPromise(
        tx.objectStore(storeName).index('byAccount').getAll(accountKey) as IDBRequest<T[]>
      )
    );
  } finally {
    db.close();
  }
}

export async function upsertAccount(profile: AccountProfile): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, 'accounts', 'readwrite', async (tx) => {
      const store = tx.objectStore('accounts');
      const existing = await reqToPromise(
        store.get(profile.accountKey) as IDBRequest<AccountProfile | undefined>
      );
      const merged: AccountProfile = existing
        ? {
            ...existing,
            ...profile,
            nickname: profile.nickname || existing.nickname,
            avatarUrl: profile.avatarUrl || existing.avatarUrl,
            regionName: profile.regionName || existing.regionName,
          }
        : profile;
      await reqToPromise(store.put(merged));
    });
  } finally {
    db.close();
  }
}

export async function upsertDailyUserRecords(records: DailyUserRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDb();
  try {
    await txPromise(db, 'dailyUser', 'readwrite', async (tx) => {
      const store = tx.objectStore('dailyUser');
      for (const rec of records) {
        const existing = await reqToPromise(
          store.get(rec.id) as IDBRequest<DailyUserRecord | undefined>
        );
        const merged: DailyUserRecord = existing
          ? {
              ...existing,
              ...rec,
              metrics: { ...existing.metrics, ...rec.metrics },
            }
          : rec;
        await reqToPromise(store.put(merged));
      }
    });
  } finally {
    db.close();
  }
}

export async function upsertStages(stages: StageInfoRecord[]): Promise<void> {
  if (stages.length === 0) return;
  const db = await openDb();
  try {
    await txPromise(db, 'stages', 'readwrite', async (tx) => {
      const store = tx.objectStore('stages');
      for (const st of stages) {
        const existing = await reqToPromise(
          store.get(st.id) as IDBRequest<StageInfoRecord | undefined>
        );
        const merged: StageInfoRecord = existing
          ? {
              ...existing,
              ...st,
              firstOnlineTime: st.firstOnlineTime ?? existing.firstOnlineTime,
              latestStats: { ...existing.latestStats, ...st.latestStats },
              durationDistribution:
                st.durationDistribution ?? existing.durationDistribution,
            }
          : st;
        await reqToPromise(store.put(merged));
      }
    });
  } finally {
    db.close();
  }
}

export async function upsertDailyStageRecords(records: DailyStageRecord[]): Promise<void> {
  if (records.length === 0) return;
  const db = await openDb();
  try {
    await txPromise(db, 'dailyStage', 'readwrite', async (tx) => {
      const store = tx.objectStore('dailyStage');
      for (const rec of records) {
        const existing = await reqToPromise(
          store.get(rec.id) as IDBRequest<DailyStageRecord | undefined>
        );
        const merged: DailyStageRecord = existing
          ? {
              ...existing,
              ...rec,
              metrics: { ...existing.metrics, ...rec.metrics },
            }
          : rec;
        await reqToPromise(store.put(merged));
      }
    });
  } finally {
    db.close();
  }
}

export async function upsertSubscriberWindow(win: SubscriberWindowRecord): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, 'subscriberWindows', 'readwrite', async (tx) => {
      const store = tx.objectStore('subscriberWindows');
      const existing = await reqToPromise(
        store.get(win.id) as IDBRequest<SubscriberWindowRecord | undefined>
      );
      if (existing && existing.source === 'api' && win.source === 'svg') {
        return; // Never overwrite higher-precision API window with SVG fallback
      }
      await reqToPromise(store.put(win));
    });
  } finally {
    db.close();
  }
}

export async function upsertAnchor(anchor: SubscriberAnchor): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, 'anchors', 'readwrite', (tx) =>
      reqToPromise(tx.objectStore('anchors').put(anchor))
    );
  } finally {
    db.close();
  }
}

export async function removeAnchor(anchorId: string): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, 'anchors', 'readwrite', (tx) =>
      reqToPromise(tx.objectStore('anchors').delete(anchorId))
    );
  } finally {
    db.close();
  }
}

export async function appendHealthLogs(logs: HealthLogEntry[], maxPerAccount = 200): Promise<void> {
  if (logs.length === 0) return;
  const db = await openDb();
  try {
    await txPromise(db, 'healthLogs', 'readwrite', async (tx) => {
      const store = tx.objectStore('healthLogs');
      for (const entry of logs) {
        await reqToPromise(store.put(entry));
      }
      const accountKey = logs[0].accountKey;
      const existing = await reqToPromise(
        store.index('byAccount').getAll(accountKey) as IDBRequest<HealthLogEntry[]>
      );
      if (existing.length > maxPerAccount) {
        const sorted = existing.sort((a, b) => b.timestamp - a.timestamp);
        for (const old of sorted.slice(maxPerAccount)) {
          await reqToPromise(store.delete(old.id));
        }
      }
    });
  } finally {
    db.close();
  }
}

export async function clearAccountData(accountKey: string): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, [...STORE_NAMES], 'readwrite', async (tx) => {
      await reqToPromise(tx.objectStore('accounts').delete(accountKey));
      for (const s of [
        'dailyUser',
        'stages',
        'dailyStage',
        'subscriberWindows',
        'anchors',
        'healthLogs',
        'stageReviews',
        'reviewSyncMeta',
        'reviewBookmarks',
        'stageUpdateLogs',
      ] as const) {
        const store = tx.objectStore(s);
        const items = await reqToPromise(
          store.index('byAccount').getAllKeys(accountKey)
        );
        for (const k of items) {
          await reqToPromise(store.delete(k));
        }
      }
      await reqToPromise(tx.objectStore('creatorLevels').delete(accountKey));
    });
  } finally {
    db.close();
  }
  const settings = await getSettings();
  await saveSettings({
    ...(settings.activeAccountKey === accountKey ? { activeAccountKey: null } : {}),
    pinnedSidebarStages: (settings.pinnedSidebarStages ?? []).filter(
      (pin) => pin.accountKey !== accountKey
    ),
  });
}

export async function upsertStageReviews(
  reviews: StageReviewRecord[],
  meta: ReviewSyncMetaRecord
): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, ['stageReviews', 'reviewSyncMeta'], 'readwrite', async (tx) => {
      const revStore = tx.objectStore('stageReviews');
      for (const rev of reviews) {
        await reqToPromise(revStore.put(rev));
      }
      await reqToPromise(tx.objectStore('reviewSyncMeta').put(meta));
    });
  } finally {
    db.close();
  }
}

export async function getStageReviewsBundle(
  accountKey: string,
  stageId: string
): Promise<StageReviewsBundle> {
  const db = await openDb();
  try {
    const { reviews, meta } = await txPromise(
      db,
      ['stageReviews', 'reviewSyncMeta'],
      'readonly',
      async (tx) => {
        const revList = await reqToPromise(
          tx
            .objectStore('stageReviews')
            .index('byStage')
            .getAll([accountKey, stageId]) as IDBRequest<StageReviewRecord[]>
        );
        const metaRec = await reqToPromise(
          tx
            .objectStore('reviewSyncMeta')
            .get(`${accountKey}:${stageId}`) as IDBRequest<ReviewSyncMetaRecord | undefined>
        );
        return { reviews: revList, meta: metaRec ?? null };
      }
    );

    reviews.sort((a, b) => {
      if (a.floorId !== null && b.floorId !== null) return b.floorId - a.floorId;
      return b.createdTs - a.createdTs;
    });

    return {
      meta,
      reviews,
      templateContents: detectTemplateContents(reviews),
    };
  } finally {
    db.close();
  }
}

export async function upsertCreatorLevel(record: CreatorLevelRecord): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, 'creatorLevels', 'readwrite', (tx) =>
      reqToPromise(tx.objectStore('creatorLevels').put(record))
    );
  } finally {
    db.close();
  }
}

export async function getCreatorLevel(
  accountKey: string
): Promise<CreatorLevelRecord | null> {
  const db = await openDb();
  try {
    const res = await txPromise(db, 'creatorLevels', 'readonly', (tx) =>
      reqToPromise(
        tx.objectStore('creatorLevels').get(accountKey) as IDBRequest<
          CreatorLevelRecord | undefined
        >
      )
    );
    return res ?? null;
  } finally {
    db.close();
  }
}

export async function upsertStageUpdateLog(record: StageUpdateLogRecord): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, 'stageUpdateLogs', 'readwrite', (tx) =>
      reqToPromise(tx.objectStore('stageUpdateLogs').put(record))
    );
  } finally {
    db.close();
  }
}

export async function getStageUpdateLog(
  accountKey: string,
  stageId: string
): Promise<StageUpdateLogRecord | null> {
  const db = await openDb();
  try {
    const res = await txPromise(db, 'stageUpdateLogs', 'readonly', (tx) =>
      reqToPromise(
        tx.objectStore('stageUpdateLogs').get(`${accountKey}:${stageId}`) as IDBRequest<
          StageUpdateLogRecord | undefined
        >
      )
    );
    return res ?? null;
  } finally {
    db.close();
  }
}

export async function updateReviewSubs(
  reviewId: string,
  subs: StageSubReply[]
): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, 'stageReviews', 'readwrite', async (tx) => {
      const store = tx.objectStore('stageReviews');
      const existing = await reqToPromise(
        store.get(reviewId) as IDBRequest<StageReviewRecord | undefined>
      );
      if (existing) {
        existing.subs = subs;
        await reqToPromise(store.put(existing));
      }
    });
  } finally {
    db.close();
  }
}

export async function saveCustomFont(record: CustomFontRecord): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, 'customFonts', 'readwrite', (tx) =>
      reqToPromise(tx.objectStore('customFonts').put(record))
    );
  } finally {
    db.close();
  }
}

export async function getCustomFont(): Promise<CustomFontRecord | null> {
  const db = await openDb();
  try {
    const res = await txPromise(db, 'customFonts', 'readonly', (tx) =>
      reqToPromise(
        tx.objectStore('customFonts').get('active') as IDBRequest<
          CustomFontRecord | undefined
        >
      )
    );
    return res ?? null;
  } finally {
    db.close();
  }
}

export async function clearCustomFont(): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, 'customFonts', 'readwrite', (tx) =>
      reqToPromise(tx.objectStore('customFonts').delete('active'))
    );
  } finally {
    db.close();
  }
}

export async function upsertReviewBookmark(bookmark: ReviewBookmarkRecord): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, 'reviewBookmarks', 'readwrite', (tx) =>
      reqToPromise(tx.objectStore('reviewBookmarks').put(bookmark))
    );
  } finally {
    db.close();
  }
}

export async function deleteReviewBookmark(bookmarkId: string): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, 'reviewBookmarks', 'readwrite', (tx) =>
      reqToPromise(tx.objectStore('reviewBookmarks').delete(bookmarkId))
    );
  } finally {
    db.close();
  }
}

export async function getStageReviewBookmarks(
  accountKey: string,
  stageId: string
): Promise<ReviewBookmarkRecord[]> {
  const db = await openDb();
  try {
    return await txPromise(db, 'reviewBookmarks', 'readonly', (tx) =>
      reqToPromise(
        tx
          .objectStore('reviewBookmarks')
          .index('byStage')
          .getAll([accountKey, stageId]) as IDBRequest<ReviewBookmarkRecord[]>
      )
    );
  } finally {
    db.close();
  }
}

export async function getAccountPendingBookmarks(
  accountKey: string
): Promise<PendingBookmarkDetail[]> {
  if (!accountKey) return [];
  const db = await openDb();
  try {
    const { bookmarks, stages, reviews } = await txPromise(
      db,
      ['reviewBookmarks', 'stages', 'stageReviews'],
      'readonly',
      async (tx) => {
        const bm = await reqToPromise(
          tx
            .objectStore('reviewBookmarks')
            .index('byAccount')
            .getAll(accountKey) as IDBRequest<ReviewBookmarkRecord[]>
        );
        const st = await reqToPromise(
          tx
            .objectStore('stages')
            .index('byAccount')
            .getAll(accountKey) as IDBRequest<StageInfoRecord[]>
        );
        const rv = await reqToPromise(
          tx
            .objectStore('stageReviews')
            .index('byAccount')
            .getAll(accountKey) as IDBRequest<StageReviewRecord[]>
        );
        return { bookmarks: bm, stages: st, reviews: rv };
      }
    );

    const stageNameMap = new Map<string, string>();
    for (const s of stages) stageNameMap.set(s.stageId, s.stageName);

    const reviewMap = new Map<string, StageReviewRecord>();
    for (const r of reviews) reviewMap.set(`${r.stageId}:${r.replyId}`, r);

    return bookmarks
      .filter((b) => b.status === 'todo')
      .map((b) => {
        const rv = reviewMap.get(`${b.stageId}:${b.replyId}`);
        return {
          id: b.id,
          accountKey: b.accountKey,
          stageId: b.stageId,
          stageName: stageNameMap.get(b.stageId) || b.stageId,
          replyId: b.replyId,
          note: b.note ?? '',
          updatedAt: b.updatedAt,
          reviewContent: rv?.content ?? '',
          reviewUserName: rv?.userName ?? '',
          isRecommend: rv ? rv.isRecommend : null,
          createdTimeStr: rv?.createdTimeStr ?? '',
        };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } finally {
    db.close();
  }
}

// JSON exports omit local-only state (for example the font file). Keep the
// rollback copy in memory and restore every store in a single transaction.
export async function prepareImportRollback(): Promise<() => Promise<void>> {
  const settings = await getSettings();
  const db = await openDb();
  const stores = [...STORE_NAMES];
  const snapshot = await txPromise(db, stores, 'readonly', (tx) =>
    Promise.all(stores.map((name) => reqToPromise(tx.objectStore(name).getAll())))
  ).finally(() => db.close());

  return async () => {
    const target = await openDb();
    try {
      await txPromise(target, stores, 'readwrite', (tx) => {
        stores.forEach((name, index) => {
          const store = tx.objectStore(name);
          store.clear();
          for (const row of snapshot[index]) store.put(row);
        });
      });
    } finally {
      target.close();
    }
    await saveSettings(settings);
  };
}

export async function clearAllData(): Promise<void> {
  const db = await openDb();
  try {
    await txPromise(db, [...STORE_NAMES], 'readwrite', async (tx) => {
      for (const s of STORE_NAMES) {
        await reqToPromise(tx.objectStore(s).clear());
      }
    });
  } finally {
    db.close();
  }
  await saveSettings({
    activeAccountKey: null,
    pinnedSidebarStages: [],
    hasEverPinnedStage: false,
    customFontName: '',
    customFontFamily: '',
    fontPreset: 'system',
    lastSyncAt: null,
    lastSyncStatus: 'idle',
    badgeSeverity: null,
  });
}

export async function getDashboardSnapshot(
  requestedAccountKey?: string | null
): Promise<DashboardSnapshot> {
  const settings = await getSettings();
  const accounts = (await getAllFromStore<AccountProfile>('accounts')).sort(
    (a, b) => b.updatedAt - a.updatedAt
  );

  const chosenKey =
    requestedAccountKey ??
    (settings.activeAccountKey &&
    accounts.some((a) => a.accountKey === settings.activeAccountKey)
      ? settings.activeAccountKey
      : accounts[0]?.accountKey ?? null);

  const activeAccount = accounts.find((a) => a.accountKey === chosenKey) ?? null;

  if (!activeAccount) {
    return {
      settings,
      accounts,
      activeAccount: null,
      creatorLevel: null,
      dailyUser: [],
      stages: [],
      dailyStage: [],
      subscriberWindows: [],
      anchors: [],
      stitchedSubscribers: null,
      healthLogs: [],
    };
  }

  const isMinimal = settings.focusMode === 'unique_only';

  const [
    creatorLevel,
    dailyUser,
    stages,
    dailyStage,
    subscriberWindows,
    anchors,
    healthLogs,
  ] = await Promise.all([
    getCreatorLevel(activeAccount.accountKey),
    getByAccountFromStore<DailyUserRecord>('dailyUser', activeAccount.accountKey),
    isMinimal
      ? Promise.resolve<StageInfoRecord[]>([])
      : getByAccountFromStore<StageInfoRecord>('stages', activeAccount.accountKey),
    isMinimal
      ? Promise.resolve<DailyStageRecord[]>([])
      : getByAccountFromStore<DailyStageRecord>('dailyStage', activeAccount.accountKey),
    getByAccountFromStore<SubscriberWindowRecord>(
      'subscriberWindows',
      activeAccount.accountKey
    ),
    getByAccountFromStore<SubscriberAnchor>('anchors', activeAccount.accountKey),
    getByAccountFromStore<HealthLogEntry>('healthLogs', activeAccount.accountKey),
  ]);

  dailyUser.sort((a, b) => a.date.localeCompare(b.date));
  dailyStage.sort((a, b) => a.date.localeCompare(b.date));
  stages.sort((a, b) => (b.latestOnlineTime ?? 0) - (a.latestOnlineTime ?? 0));
  anchors.sort((a, b) => a.date.localeCompare(b.date));
  healthLogs.sort((a, b) => b.timestamp - a.timestamp);

  const stitchedSubscribers = stitchSubscriberHistory(subscriberWindows, anchors);

  return {
    settings,
    accounts,
    activeAccount,
    creatorLevel,
    dailyUser,
    stages,
    dailyStage,
    subscriberWindows,
    anchors,
    stitchedSubscribers,
    healthLogs,
  };
}
