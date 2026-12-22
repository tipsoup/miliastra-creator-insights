import { sanitizeAssetUrl } from './assetUrl';
import { getRegionTimezoneOffset } from './precision';
import type {
  ReviewIntegrityChecks,
  ReviewSyncMetaRecord,
  StageReviewRecord,
  StageSubReply,
  StageUpdateLogItem,
  StageUpdateLogRecord,
} from './types';

const SORT_FLOOR_DESC = 'SORT_TYPE_FLOOR_DESC';
const SORT_HOT = 'SORT_TYPE_HOT';
const PAGE_SIZE = 20;
const TAIL_CONFIRM = 2;
const MAX_RETRIES = 4;
const MAX_PAGES = 500;

interface PassResult {
  sortType: string;
  pages: number;
  error?: string;
  truncated: boolean;
  rows: Omit<StageReviewRecord, 'id' | 'accountKey' | 'stageId'>[];
}

export function getReviewsEndpoint(region: string): { url: string; lang: string } {
  const isGlobal = region.startsWith('os_');
  return isGlobal
    ? {
        url: 'https://bbs-api-os.hoyolab.com/community/ugc_community/web/api/reply/list?lang=en-us',
        lang: 'en-us',
      }
    : {
        url: 'https://bbs-api.miyoushe.com/community/ugc_community/web/api/reply/list?lang=zh-cn',
        lang: 'zh-cn',
      };
}

export function getSubRepliesEndpoint(region: string): { url: string; lang: string } {
  const isGlobal = region.startsWith('os_');
  return isGlobal
    ? {
        url: 'https://bbs-api-os.hoyolab.com/community/ugc_community/web/api/level/reply/sub_replies?lang=en-us',
        lang: 'en-us',
      }
    : {
        url: 'https://bbs-api.miyoushe.com/community/ugc_community/web/api/level/reply/sub_replies?lang=zh-cn',
        lang: 'zh-cn',
      };
}

export function getOfficialCommentDetailUrl(
  stageId: string,
  region: string,
  replyId: string
): string {
  const host = region.startsWith('os_') ? 'https://act.hoyolab.com' : 'https://act.miyoushe.com';
  return `${host}/ys/ugc_community/level-detail/index.html?mhy_presentation_style=fullscreen#/sub-comment?evaluation_id=${encodeURIComponent(
    replyId
  )}&region=${encodeURIComponent(region)}&level_id=${encodeURIComponent(stageId)}`;
}

export function getStageNewsEndpoint(
  stageId: string,
  region: string,
  pageNum = 1,
  pageSize = 20
): string {
  const isGlobal = region.startsWith('os_');
  const host = isGlobal ? 'https://bbs-api-os.hoyolab.com' : 'https://bbs-api.miyoushe.com';
  const lang = isGlobal ? 'en-us' : 'zh-cn';
  return `${host}/community/ugc_community/web/api/developer/news_list?page_num=${pageNum}&page_size=${pageSize}&level_id=${encodeURIComponent(
    stageId
  )}&region=${encodeURIComponent(region)}&lang=${lang}&uid=`;
}

export function getOfficialStageDetailUrl(stageId: string, region: string): string {
  const host = region.startsWith('os_') ? 'https://act.hoyolab.com' : 'https://act.miyoushe.com';
  return `${host}/ys/ugc_community/mx/?utm_source=gamesharing#/pages/level-detail/index?id=${encodeURIComponent(
    stageId
  )}&region=${encodeURIComponent(region)}`;
}

export function getOfficialUpdateLogUrl(stageId: string, region: string): string {
  const host = region.startsWith('os_') ? 'https://act.hoyolab.com' : 'https://act.miyoushe.com';
  return `${host}/ys/ugc_community/level-detail/index.html?mhy_presentation_style=fullscreen#/update-log?level_id=${encodeURIComponent(
    stageId
  )}&region=${encodeURIComponent(region)}`;
}

export function formatUnixToDateAndTime(
  ts: number,
  region = 'cn_gf01'
): { date: string; timeStr: string } {
  if (!Number.isFinite(ts) || ts <= 0) return { date: '', timeStr: '' };
  const { offsetHours } = getRegionTimezoneOffset(region);
  const d = new Date((ts + offsetHours * 3600) * 1000);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return {
    date: `${yyyy}-${mm}-${dd}`,
    timeStr: `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`,
  };
}

function toInt(val: unknown, fallback = 0): number {
  const n = Number(String(val ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

function parseSubReplies(raw: unknown, region: string): StageSubReply[] {
  if (!Array.isArray(raw)) return [];
  const out: StageSubReply[] = [];
  for (const s of raw) {
    if (!s || typeof s !== 'object') continue;
    const rec = s as Record<string, unknown>;
    const u = (rec.user_info as Record<string, unknown>) ?? {};
    const rUser = ((rec.r_user ?? rec.reply_to_user) as Record<string, unknown>) ?? null;
    const st = (rec.reply_stat as Record<string, unknown>) ?? {};
    const ts = toInt(rec.created_at, 0);
    const { date, timeStr } = formatUnixToDateAndTime(ts, region);
    const rawAvatar = u.avatar ?? u.avatar_url;
    out.push({
      replyId: String(rec.reply_id ?? ''),
      uid: String(u.uid ?? ''),
      userName: String(u.nickname ?? ''),
      avatarUrl: sanitizeAssetUrl(rawAvatar),
      replyToUid: rUser && rUser.uid ? String(rUser.uid) : undefined,
      replyToUserName: rUser && rUser.nickname ? String(rUser.nickname) : undefined,
      content: String(rec.content ?? ''),
      createdTs: ts,
      createdDate: date,
      createdTimeStr: timeStr,
      isRecommend: Boolean(rec.is_recommend),
      likeCount: toInt(st.like_count, 0),
    });
  }
  // Oldest first for sub-replies chronological reading
  return out.sort((a, b) => a.createdTs - b.createdTs);
}

export function parseReplyListRows(
  data: Record<string, unknown>,
  region = 'cn_gf01'
): Omit<StageReviewRecord, 'id' | 'accountKey' | 'stageId'>[] {
  const list = Array.isArray(data.reply_list) ? data.reply_list : [];
  const out: Omit<StageReviewRecord, 'id' | 'accountKey' | 'stageId'>[] = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const st = (r.reply_stat as Record<string, unknown>) ?? {};
    const u = (r.user_info as Record<string, unknown>) ?? {};
    const floorRaw = r.floor_id;
    const floorParsed =
      floorRaw === null || floorRaw === undefined || floorRaw === ''
        ? null
        : toInt(floorRaw, -1);
    const floorId = floorParsed !== null && floorParsed >= 0 ? floorParsed : null;
    const ts = toInt(r.created_at, 0);
    const { date, timeStr } = formatUnixToDateAndTime(ts, region);

    const rawAvatar = u.avatar ?? u.avatar_url;
    out.push({
      replyId: String(r.reply_id ?? ''),
      floorId,
      uid: String(u.uid ?? ''),
      userName: String(u.nickname ?? ''),
      avatarUrl: sanitizeAssetUrl(rawAvatar),
      content: String(r.content ?? ''),
      createdTs: ts,
      createdDate: date,
      createdTimeStr: timeStr,
      ipRegion: String(r.client_ip ?? ''),
      isRecommend: Boolean(r.is_recommend),
      likeCount: toInt(st.like_count, 0),
      replyCount: toInt(st.reply_count, 0),
      isOwner: Boolean(r.is_owner),
      subs: parseSubReplies(r.sub_replies, region),
    });
  }

  return out;
}

export function mergeDualPassReviews(
  accountKey: string,
  stageId: string,
  passes: PassResult[]
): StageReviewRecord[] {
  const map = new Map<string, StageReviewRecord>();

  for (const pass of passes) {
    for (const row of pass.rows) {
      const mergeKey =
        row.floorId !== null ? `f:${row.floorId}` : `r:${row.replyId}`;
      const existing = map.get(mergeKey);
      if (!existing) {
        map.set(mergeKey, {
          id: `${accountKey}:${stageId}:${mergeKey}`,
          accountKey,
          stageId,
          ...row,
        });
      } else {
        existing.likeCount = Math.max(existing.likeCount, row.likeCount);
        existing.replyCount = Math.max(existing.replyCount, row.replyCount);
        if (row.subs.length > existing.subs.length) {
          existing.subs = row.subs;
        }
      }
    }
  }

  // Newest first for top-level reviews
  return Array.from(map.values()).sort((a, b) => {
    if (b.createdTs !== a.createdTs) return b.createdTs - a.createdTs;
    return (b.floorId ?? 0) - (a.floorId ?? 0);
  });
}

export function evaluateReviewIntegrity(
  rows: StageReviewRecord[],
  totalExpected: number,
  passes: PassResult[]
): { passed: boolean; checks: ReviewIntegrityChecks } {
  const countMatchesTotal = rows.length === totalExpected;
  const replyIdUnique =
    rows.length > 0
      ? new Set(rows.map((r) => r.replyId)).size === rows.length
      : totalExpected === 0;

  const floors = rows
    .map((r) => r.floorId)
    .filter((f): f is number => f !== null)
    .sort((a, b) => a - b);

  let floorIdentity = false;
  if (floors.length > 0) {
    const span = floors[floors.length - 1] - floors[0] + 1;
    let holes = 0;
    for (let i = 1; i < floors.length; i += 1) {
      holes += Math.max(0, floors[i] - floors[i - 1] - 1);
    }
    floorIdentity = span - holes === floors.length;
  } else if (totalExpected === 0) {
    floorIdentity = true;
  }

  const noDegradedPass = passes.every(
    (p) => !p.error && p.pages > 0 && !p.truncated
  );
  const allPassesProduced = passes.every((p) => p.pages > 0);
  const floorIdPresent = rows.every((r) => r.floorId !== null);

  const checks: ReviewIntegrityChecks = {
    countMatchesTotal,
    replyIdUnique,
    floorIdentity,
    noDegradedPass,
    allPassesProduced,
    floorIdPresent,
  };
  const passed = Object.values(checks).every(Boolean);
  return { passed, checks };
}

export function detectTemplateContents(
  reviews: StageReviewRecord[],
  minCount = 3
): string[] {
  const counts = new Map<string, number>();
  for (const r of reviews) {
    const text = r.content.trim();
    if (!text || text.length > 60) continue;
    counts.set(text, (counts.get(text) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .filter(([, count]) => count >= minCount)
    .sort((a, b) => b[1] - a[1])
    .map(([text]) => text);
}

function sleepWithJitter(baseMs: number): Promise<void> {
  const safeBase = Math.max(500, baseMs);
  const jitter = Math.round((Math.random() * 2 - 1) * 150);
  return new Promise((resolve) => setTimeout(resolve, Math.max(400, safeBase + jitter)));
}

async function postReviewPage(
  url: string,
  body: Record<string, unknown>
): Promise<Record<string, unknown>> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json;charset=UTF-8',
          Accept: 'application/json, text/plain, */*',
        },
        body: JSON.stringify(body),
      });
      if (resp.status === 429 || resp.status >= 500) {
        lastErr = new Error(`HTTP ${resp.status}`);
        const retryAfterSec = Number(resp.headers?.get?.('Retry-After') ?? 0);
        const backoffMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(20_000, retryAfterSec * 1000)
            : Math.min(16_000, 2000 * 2 ** attempt);
        await sleepWithJitter(backoffMs);
        continue;
      }
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const json = (await resp.json()) as Record<string, unknown>;
      if (json.retcode !== 0) {
        throw new Error(`retcode=${String(json.retcode)} ${String(json.message ?? '')}`);
      }
      return json;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < MAX_RETRIES - 1) {
        await sleepWithJitter(800 * (attempt + 1));
      }
    }
  }
  throw lastErr ?? new Error('Reviews request failed');
}

interface CrawlPassOptions {
  existingByReplyId?: Map<string, StageReviewRecord>;
  expectedTotal?: number;
  stopOnKnownPages?: number;
  onCheckpoint?: (rows: Omit<StageReviewRecord, 'id' | 'accountKey' | 'stageId'>[]) => Promise<void>;
}

async function crawlReviewPass(
  url: string,
  stageId: string,
  region: string,
  sortType: string,
  delayMs: number,
  options?: CrawlPassOptions
): Promise<{ pass: PassResult; total: number; hadDelta: boolean }> {
  const pass: PassResult = { sortType, pages: 0, truncated: false, rows: [] };
  let cursor = '';
  const seenCursors = new Set<string>();
  let tail = 0;
  let total = 0;
  let consecutiveUnchangedPages = 0;
  let anyDelta = false;
  const existingMap = options?.existingByReplyId;
  const stopOnKnownPages = options?.stopOnKnownPages ?? 2;

  try {
    let completedNormally = false;
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const json = await postReviewPage(url, {
        uid: '',
        region,
        level_id: String(stageId),
        cursor: {
          next: cursor,
          size: PAGE_SIZE,
          sort_type: sortType,
        },
      });
      const data = (json.data as Record<string, unknown>) ?? {};
      total = Math.max(total, toInt(data.total, 0));
      pass.pages += 1;
      const pageRows = parseReplyListRows(data, region);
      pass.rows.push(...pageRows);

      if (options?.onCheckpoint && pass.pages % 10 === 0) {
        await options.onCheckpoint(pass.rows);
      }

      if (existingMap && existingMap.size > 0 && sortType === SORT_FLOOR_DESC) {
        let hasDelta = false;
        for (const r of pageRows) {
          const prev = existingMap.get(r.replyId);
          if (!prev || r.replyCount > prev.replyCount) {
            hasDelta = true;
            anyDelta = true;
            break;
          }
        }
        // Page-1 instant short-circuit: when total count matches archived total and Page 1 is 100% unchanged
        if (
          page === 0 &&
          !hasDelta &&
          typeof options?.expectedTotal === 'number' &&
          total === options.expectedTotal
        ) {
          completedNormally = true;
          break;
        }
        consecutiveUnchangedPages = hasDelta ? 0 : consecutiveUnchangedPages + 1;
        if (consecutiveUnchangedPages >= stopOnKnownPages) {
          completedNormally = true;
          break;
        }
      }

      await sleepWithJitter(delayMs);

      const cur = (data.cursor as Record<string, unknown>) ?? {};
      const nxt = typeof cur.next === 'string' ? cur.next : '';
      if (!cur.has_more) {
        if (!nxt) {
          completedNormally = true;
          break;
        }
        tail += 1;
        if (tail >= TAIL_CONFIRM) {
          completedNormally = true;
          break;
        }
        cursor = nxt;
        continue;
      }

      tail = 0;
      if (!nxt || seenCursors.has(nxt)) {
        completedNormally = true;
        break;
      }
      seenCursors.add(nxt);
      cursor = nxt;
    }
    if (!completedNormally) {
      pass.truncated = true;
    }
  } catch (err) {
    pass.error = err instanceof Error ? err.message : String(err);
  }

  return { pass, total, hadDelta: anyDelta || !existingMap || existingMap.size === 0 };
}

export function backfillReviewAvatars(
  reviews: StageReviewRecord[],
  knownUidAvatars?: Map<string, string>
): StageReviewRecord[] {
  const avatarByUid = new Map<string, string>();
  if (knownUidAvatars) {
    for (const [uid, url] of knownUidAvatars.entries()) {
      if (uid && url) avatarByUid.set(uid, url);
    }
  }
  for (const r of reviews) {
    if (r.uid && r.avatarUrl) avatarByUid.set(r.uid, r.avatarUrl);
    for (const s of r.subs) {
      if (s.uid && s.avatarUrl) avatarByUid.set(s.uid, s.avatarUrl);
    }
  }

  return reviews.map((r) => ({
    ...r,
    avatarUrl: r.avatarUrl || avatarByUid.get(r.uid),
    subs: r.subs.map((s) => ({
      ...s,
      avatarUrl: s.avatarUrl || avatarByUid.get(s.uid),
    })),
  }));
}

export async function fetchSubRepliesForFloor(
  stageId: string,
  region: string,
  parentReplyId: string,
  delayMs = 600
): Promise<StageSubReply[]> {
  const { url } = getSubRepliesEndpoint(region);
  const byId = new Map<string, StageSubReply>();
  let cursor = '';
  const seenCursors = new Set<string>();

  for (let page = 0; page < 50; page += 1) {
    const json = await postReviewPage(url, {
      parent_reply_id: String(parentReplyId),
      uid: '',
      region,
      level_id: String(stageId),
      cursor: {
        next: cursor,
        size: PAGE_SIZE,
        sort_type: SORT_FLOOR_DESC,
      },
    });
    const data = (json.data as Record<string, unknown>) ?? {};
    const parsed = parseSubReplies(data.reply_list, region);
    for (const item of parsed) {
      if (!byId.has(item.replyId)) {
        byId.set(item.replyId, item);
      }
    }
    const cur = (data.cursor as Record<string, unknown>) ?? {};
    const nxt = typeof cur.next === 'string' ? cur.next : '';
    if (!cur.has_more || !nxt || seenCursors.has(nxt)) break;
    seenCursors.add(nxt);
    cursor = nxt;
    await sleepWithJitter(delayMs);
  }

  return Array.from(byId.values()).sort((a, b) => a.createdTs - b.createdTs);
}

export interface FetchReviewsOptions {
  existingReviews?: StageReviewRecord[];
  previousMeta?: ReviewSyncMetaRecord | null;
  mode?: 'auto' | 'incremental' | 'full';
  subReplyBudget?: number;
  onCheckpoint?: (reviews: StageReviewRecord[], partialMeta: ReviewSyncMetaRecord) => Promise<void>;
}

function mergeArchivedAndFetchedReviews(
  accountKey: string,
  stageId: string,
  fetched: StageReviewRecord[],
  existingReviews: StageReviewRecord[]
): StageReviewRecord[] {
  const byKey = new Map<string, StageReviewRecord>();
  const keyOf = (r: StageReviewRecord) =>
    r.floorId !== null ? `f:${r.floorId}` : `r:${r.replyId}`;

  for (const prev of existingReviews) {
    byKey.set(keyOf(prev), { ...prev, subs: [...prev.subs] });
  }
  for (const cur of fetched) {
    const k = keyOf(cur);
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, {
        ...cur,
        id: `${accountKey}:${stageId}:${k}`,
        accountKey,
        stageId,
      });
    } else {
      const subsMap = new Map<string, StageSubReply>();
      for (const s of prev.subs) subsMap.set(s.replyId, s);
      for (const s of cur.subs) {
        const oldSub = subsMap.get(s.replyId);
        subsMap.set(s.replyId, oldSub ? { ...oldSub, ...s, avatarUrl: s.avatarUrl || oldSub.avatarUrl } : s);
      }
      byKey.set(k, {
        ...prev,
        ...cur,
        id: prev.id,
        avatarUrl: cur.avatarUrl || prev.avatarUrl,
        likeCount: Math.max(prev.likeCount, cur.likeCount),
        replyCount: Math.max(prev.replyCount, cur.replyCount),
        subs: Array.from(subsMap.values()).sort((a, b) => a.createdTs - b.createdTs),
      });
    }
  }
  return Array.from(byKey.values()).sort((a, b) => {
    if (b.createdTs !== a.createdTs) return b.createdTs - a.createdTs;
    return (b.floorId ?? 0) - (a.floorId ?? 0);
  });
}

export async function fetchStageReviewsOnDemand(
  accountKey: string,
  stageId: string,
  region: string,
  delayMs = 600,
  knownUidAvatars?: Map<string, string>,
  options?: FetchReviewsOptions
): Promise<{ reviews: StageReviewRecord[]; meta: ReviewSyncMetaRecord }> {
  const { url } = getReviewsEndpoint(region);
  const existingReviews = options?.existingReviews ?? [];
  const existingByReplyId = new Map(existingReviews.map((r) => [r.replyId, r]));
  const canIncremental = existingReviews.length > 0 && Boolean(options?.previousMeta?.passed);
  const effectiveMode: 'incremental' | 'full' =
    options?.mode === 'full'
      ? 'full'
      : options?.mode === 'incremental' || canIncremental
      ? 'incremental'
      : 'full';

  const buildMeta = (
    reviews: StageReviewRecord[],
    totalExp: number,
    passesList: PassResult[]
  ): ReviewSyncMetaRecord => {
    const { passed, checks } = evaluateReviewIntegrity(reviews, totalExp, passesList);
    const goodCount = reviews.filter((r) => r.isRecommend).length;
    const badCount = reviews.length - goodCount;
    const errors = passesList.map((p) => p.error).filter(Boolean).join('; ');
    const pendingSubFloors = reviews.filter((r) => r.replyCount > r.subs.length).length;
    return {
      id: `${accountKey}:${stageId}`,
      accountKey,
      stageId,
      totalExpected: totalExp,
      fetchedCount: reviews.length,
      goodCount,
      badCount,
      passed,
      checks,
      lastSyncAt: Date.now(),
      error: errors || undefined,
      syncMode: effectiveMode,
      pendingSubFloors,
    };
  };

  const p1 = await crawlReviewPass(url, stageId, region, SORT_FLOOR_DESC, delayMs, {
    existingByReplyId: effectiveMode === 'incremental' ? existingByReplyId : undefined,
    expectedTotal: options?.previousMeta?.totalExpected,
    stopOnKnownPages: 2,
    onCheckpoint: options?.onCheckpoint
      ? async (rows) => {
          const partialFetched = mergeDualPassReviews(accountKey, stageId, [
            { sortType: SORT_FLOOR_DESC, pages: 0, truncated: false, rows },
          ]);
          const merged = backfillReviewAvatars(
            mergeArchivedAndFetchedReviews(accountKey, stageId, partialFetched, existingReviews),
            knownUidAvatars
          );
          await options.onCheckpoint!(
            merged,
            buildMeta(merged, Math.max(merged.length, options.previousMeta?.totalExpected ?? 0), [])
          );
        }
      : undefined,
  });

  const p1Merged = mergeDualPassReviews(accountKey, stageId, [p1.pass]);
  const mergedAfterP1 = mergeArchivedAndFetchedReviews(
    accountKey,
    stageId,
    p1Merged,
    existingReviews
  );
  const p1Complete =
    !p1.pass.error &&
    !p1.pass.truncated &&
    (effectiveMode === 'incremental' || mergedAfterP1.length >= p1.total);

  const passes: PassResult[] = [p1.pass];
  let totalExpected = p1.total;
  if (!p1Complete) {
    const p2 = await crawlReviewPass(url, stageId, region, SORT_HOT, delayMs);
    passes.push(p2.pass);
    totalExpected = Math.max(totalExpected, p2.total);
  }

  const newlyFetched = mergeDualPassReviews(accountKey, stageId, passes);
  let reviews = mergeArchivedAndFetchedReviews(
    accountKey,
    stageId,
    newlyFetched,
    existingReviews
  );

  // Hydrate floors where replyCount > inline subs.length up to subReplyBudget (older floors still load on click)
  const budget = Math.max(0, options?.subReplyBudget ?? 160);
  const floorsNeedingSubs = reviews
    .filter((r) => r.replyCount > r.subs.length)
    .slice(0, budget);
  for (const floor of floorsNeedingSubs) {
    try {
      await sleepWithJitter(delayMs);
      const fetchedSubs = await fetchSubRepliesForFloor(stageId, region, floor.replyId, delayMs);
      if (fetchedSubs.length > 0) {
        const mergedMap = new Map<string, StageSubReply>();
        for (const s of floor.subs) mergedMap.set(s.replyId, s);
        for (const s of fetchedSubs) {
          const prev = mergedMap.get(s.replyId);
          mergedMap.set(s.replyId, prev ? { ...prev, ...s, avatarUrl: s.avatarUrl || prev.avatarUrl } : s);
        }
        floor.subs = Array.from(mergedMap.values()).sort((a, b) => a.createdTs - b.createdTs);
      }
    } catch {
      // Non-fatal: floor remains expandable on demand later
    }
  }

  reviews = backfillReviewAvatars(reviews, knownUidAvatars);
  const meta = buildMeta(reviews, Math.max(totalExpected, reviews.length), passes);
  meta.noChange =
    effectiveMode === 'incremental' &&
    !p1.hadDelta &&
    p1.total === (options?.previousMeta?.totalExpected ?? -1) &&
    floorsNeedingSubs.length === 0;

  return { reviews, meta };
}

export function parseNewsListChangeLogs(data: Record<string, unknown>): StageUpdateLogItem[] {
  const rawLogs = Array.isArray(data.change_logs) ? data.change_logs : [];
  const logs: StageUpdateLogItem[] = [];
  for (const item of rawLogs) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const version = String(obj.version ?? obj.version_name ?? '').trim();
    const content = String(obj.content ?? obj.desc ?? '').trim();
    const title = String(obj.title ?? '').trim();
    const ts = toInt(obj.updated_at ?? obj.created_at ?? obj.publish_time ?? 0, 0);
    const { date } = formatUnixToDateAndTime(ts);
    if (version || content || title) {
      logs.push({
        version: version ? (version.startsWith('v') ? version : `v${version}`) : '-',
        title,
        content,
        hasContent: Boolean(content),
        publishedAt: ts,
        publishedDate: date || String(obj.date ?? ''),
      });
    }
  }
  return logs;
}

async function getJsonPage(url: string): Promise<Record<string, unknown>> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json, text/plain, */*' },
      });
      if (resp.status === 429 || resp.status >= 500) {
        lastErr = new Error(`HTTP ${resp.status}`);
        await sleepWithJitter(700 * (attempt + 1));
        continue;
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as Record<string, unknown>;
      if (json.retcode !== 0) {
        throw new Error(`retcode=${String(json.retcode)} ${String(json.message ?? '')}`);
      }
      return json;
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
      if (attempt < MAX_RETRIES - 1) await sleepWithJitter(700 * (attempt + 1));
    }
  }
  throw lastErr ?? new Error('GET request failed');
}

export async function fetchStageUpdateLog(
  accountKey: string,
  stageId: string,
  region: string
): Promise<StageUpdateLogRecord> {
  const logs: StageUpdateLogItem[] = [];
  let sourceNote: string | undefined;

  try {
    const pageSize = 20;
    for (let page = 1; page <= 5; page += 1) {
      const url = getStageNewsEndpoint(stageId, region, page, pageSize);
      const json = await getJsonPage(url);
      const data = (json.data as Record<string, unknown>) ?? {};
      const parsed = parseNewsListChangeLogs(data);
      logs.push(...parsed);
      const rawCount = Array.isArray(data.change_logs) ? data.change_logs.length : 0;
      if (rawCount < pageSize) break;
      await sleepWithJitter(550);
    }

    if (logs.length === 0) {
      sourceNote = '该奇域暂未发布公开版本更新日志。';
    }
  } catch (err) {
    sourceNote =
      err instanceof Error
        ? `获取更新日志失败 (${err.message})，可点击「官方更新日志」直接查看。`
        : '获取更新日志失败，可点击「官方更新日志」直接查看。';
  }

  return {
    id: `${accountKey}:${stageId}`,
    accountKey,
    stageId,
    logs,
    lastSyncAt: Date.now(),
    sourceNote,
  };
}
