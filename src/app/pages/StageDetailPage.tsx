import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  History,
  MessageSquare,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Star,
} from 'lucide-react';
import { sanitizeAssetUrl } from '../../core/assetUrl';
import { formatMetricPoint, formatUnixTimestamp } from '../../core/precision';
import { computeSentimentByStageUpdate } from '../../core/reviewAnalytics';
import {
  formatUnixToDateAndTime,
  getOfficialCommentDetailUrl,
  getOfficialStageDetailUrl,
  getOfficialUpdateLogUrl,
} from '../../core/reviewsClient';
import type {
  DashboardSnapshot,
  ReviewBookmarkRecord,
  ReviewBookmarkStatus,
  StageReviewRecord,
  StageReviewsBundle,
  StageSubReply,
  StageUpdateLogRecord,
} from '../../core/types';
import { sendRuntimeMessage } from '../../extension/protocol';
import { getStageMetricLabel, t, type ResolvedLocale } from '../../i18n';
import { CustomSelect } from '../../ui/components/CustomSelect';
import { DeltaValue } from '../../ui/components/DeltaValue';
import { EChart, getChartPalette } from '../../ui/components/EChart';
import {
  type ChartEventMarker,
  InteractiveTrendChart,
} from '../../ui/components/InteractiveTrendChart';
import { ReviewSentimentBadge } from '../../ui/components/ReviewSentimentBadge';
import { StageCover } from '../../ui/components/StageCover';

interface StageDetailPageProps {
  snapshot: DashboardSnapshot;
  stageId: string;
  initialMetric?: string;
  rangeDays: number | 'all';
  theme: 'light' | 'dark';
  locale: ResolvedLocale;
  isPinned?: boolean;
  onTogglePin?: () => void;
  onBack: () => void;
  onRefresh: () => Promise<void>;
}

const STAGE_TREND_KEYS = [
  'METRIC_STAGE_TYPE_STAGE_HOT_SCORE',
  'METRIC_STAGE_TYPE_AVG_TIME',
  'METRIC_STAGE_TYPE_GOOD_RATE',
  'METRIC_STAGE_TYPE_COVER_CLICK_RATE',
  'METRIC_STAGE_TYPE_REVIEW_TOTAL',
] as const;

function addDays(dateStr: string, offset: number): string {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (!Number.isFinite(ms)) return dateStr;
  return new Date(ms + offset * 86400000).toISOString().slice(0, 10);
}

const ReviewItemCard: React.FC<{
  rev: StageReviewRecord;
  stageId: string;
  region: string;
  accountKey: string;
  creatorUid: string;
  avatarByUid: Map<string, string>;
  locale: ResolvedLocale;
  showIp: boolean;
  showAvatar: boolean;
  bookmark?: ReviewBookmarkRecord;
  onSaveBookmark?: (reviewId: string, status: ReviewBookmarkStatus, note: string) => Promise<void>;
  onDeleteBookmark?: (reviewId: string) => Promise<void>;
  onSubsLoaded: (reviewId: string, subs: StageSubReply[]) => void;
}> = ({
  rev,
  stageId,
  region,
  accountKey,
  creatorUid,
  avatarByUid,
  locale,
  showIp,
  showAvatar,
  bookmark,
  onSaveBookmark,
  onDeleteBookmark,
  onSubsLoaded,
}) => {
  const [expanded, setExpanded] = useState(false);
  const [loadingSubs, setLoadingSubs] = useState(false);
  const [editingBookmark, setEditingBookmark] = useState(false);
  const [noteDraft, setNoteDraft] = useState(bookmark?.note ?? '');

  useEffect(() => {
    setNoteDraft(bookmark?.note ?? '');
  }, [bookmark?.note]);

  const handleStarClick = async () => {
    if (!onSaveBookmark) return;
    if (!bookmark) {
      await onSaveBookmark(rev.replyId, 'todo', '');
      setEditingBookmark(true);
    } else {
      setEditingBookmark((v) => !v);
    }
  };

  const tintBg = rev.isRecommend ? 'var(--review-good-soft)' : 'var(--review-bad-soft)';
  const accentBorder = rev.isRecommend ? 'var(--review-good)' : 'var(--review-bad)';
  const topAvatar = sanitizeAssetUrl(rev.avatarUrl || avatarByUid.get(rev.uid));

  const handleToggleExpand = async () => {
    const next = !expanded;
    setExpanded(next);
    if (next && rev.replyCount > rev.subs.length && !loadingSubs && accountKey) {
      setLoadingSubs(true);
      const res = await sendRuntimeMessage<StageSubReply[]>({
        type: 'FETCH_FLOOR_SUB_REPLIES',
        accountKey,
        stageId,
        region,
        reviewId: rev.id,
        parentReplyId: rev.replyId,
      });
      setLoadingSubs(false);
      if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
        onSubsLoaded(rev.id, res.data);
      }
    }
  };

  return (
    <div
      style={{
        padding: '10px 12px',
        borderRadius: 6,
        border: '1px solid var(--border-subtle)',
        borderLeft: `3px solid ${accentBorder}`,
        background: tintBg,
        marginBottom: 8,
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          marginBottom: 5,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flexWrap: 'wrap' }}>
          {showAvatar && topAvatar && (
            <img
              src={topAvatar}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              style={{ width: 22, height: 22, borderRadius: '50%', objectFit: 'cover' }}
            />
          )}
          <bdi className="mci-nickname mci-selectable" style={{ fontSize: '0.9615rem', fontWeight: 600 }}>
            {rev.userName || t(locale, 'anonymousPlayer')}
          </bdi>
          {creatorUid && rev.uid === creatorUid && (
            <span className="mci-pill-badge mci-pill-info" style={{ fontSize: '0.7692rem', padding: '0 6px' }}>
              {t(locale, 'authorBadge')}
            </span>
          )}
          {rev.floorId !== null && (
            <span className="tnum" style={{ color: 'var(--text-muted)', fontSize: '0.8846rem' }}>
              #{rev.floorId}
            </span>
          )}
          {showIp && rev.ipRegion && (
            <span style={{ color: 'var(--text-muted)', fontSize: '0.8846rem' }}>
              {rev.ipRegion}
            </span>
          )}
        </div>
        <ReviewSentimentBadge isRecommend={rev.isRecommend} locale={locale} />
      </div>

      <div className="mci-selectable" style={{ fontSize: '0.9615rem', lineHeight: 1.55, wordBreak: 'break-word' }}>
        {rev.content}
      </div>

      <div
        className="tnum"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
          marginTop: 6,
          fontSize: '0.8462rem',
          color: 'var(--text-muted)',
        }}
      >
        <span>
          {rev.createdTimeStr} · {t(locale, 'likesLabel')} {rev.likeCount}
        </span>

        {rev.replyCount > 0 || rev.subs.length > 0 ? (
          <button
            type="button"
            onClick={() => void handleToggleExpand()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              padding: '1px 6px',
              borderRadius: 4,
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-surface)',
              color: 'var(--accent)',
              fontSize: '0.8462rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <span>
              {t(locale, 'repliesLabel')} {Math.max(rev.replyCount, rev.subs.length)}
            </span>
            <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
          </button>
        ) : (
          <span>
            {t(locale, 'repliesLabel')} 0
          </span>
        )}

        {onSaveBookmark && (
          <button
            type="button"
            onClick={() => void handleStarClick()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 3,
              padding: '1px 6px',
              borderRadius: 4,
              border: `1px solid ${bookmark ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
              background: bookmark ? 'var(--accent-soft)' : 'var(--bg-surface)',
              color: bookmark ? 'var(--accent)' : 'var(--text-muted)',
              fontSize: '0.8462rem',
              fontWeight: bookmark ? 600 : 500,
              cursor: 'pointer',
            }}
          >
            <Star size={11} fill={bookmark ? 'currentColor' : 'none'} />
            <span>
              {bookmark
                ? bookmark.status === 'todo'
                  ? t(locale, 'bookmarkTodo')
                  : bookmark.status === 'done'
                  ? t(locale, 'bookmarkDone')
                  : t(locale, 'bookmarkRef')
                : t(locale, 'bookmarkAdd')}
            </span>
          </button>
        )}

        <a
          href={getOfficialCommentDetailUrl(stageId, region, rev.replyId)}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            marginLeft: 'auto',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            color: 'var(--text-muted)',
            textDecoration: 'underline',
            textUnderlineOffset: 3,
            fontSize: '0.8462rem',
          }}
        >
          {t(locale, 'officialCommentLink')} <ExternalLink size={10} />
        </a>
      </div>

      {editingBookmark && bookmark && onSaveBookmark && (
        <div
          style={{
            marginTop: 8,
            padding: '7px 9px',
            borderRadius: 6,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 6,
          }}
        >
          {(['todo', 'done', 'reference'] as const).map((st) => (
            <button
              key={st}
              type="button"
              className={`mci-seg-btn ${bookmark.status === st ? 'active' : ''}`}
              style={{ padding: '2px 7px', fontSize: '0.8462rem' }}
              onClick={() => void onSaveBookmark(rev.replyId, st, noteDraft)}
            >
              {st === 'todo'
                ? t(locale, 'bookmarkTodo')
                : st === 'done'
                ? t(locale, 'bookmarkDone')
                : t(locale, 'bookmarkRef')}
            </button>
          ))}
          <input
            type="text"
            className="mci-input"
            style={{ flex: 1, minWidth: 140, padding: '3px 7px', fontSize: '0.8846rem' }}
            placeholder={t(locale, 'bookmarkNotePlaceholder')}
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            onBlur={() => {
              if (noteDraft !== (bookmark.note ?? '')) {
                void onSaveBookmark(rev.replyId, bookmark.status, noteDraft);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                void onSaveBookmark(rev.replyId, bookmark.status, noteDraft);
              }
            }}
          />
          {onDeleteBookmark && (
            <button
              type="button"
              className="mci-btn mci-btn-danger"
              style={{ padding: '2px 7px', fontSize: '0.8462rem' }}
              onClick={() => {
                setEditingBookmark(false);
                void onDeleteBookmark(rev.replyId);
              }}
            >
              {t(locale, 'bookmarkRemove')}
            </button>
          )}
        </div>
      )}

      {expanded && (
        <div
          style={{
            marginTop: 8,
            paddingLeft: 12,
            borderLeft: '2px solid var(--border-strong)',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          {loadingSubs ? (
            <div style={{ fontSize: '0.8846rem', color: 'var(--text-muted)' }}>
              {t(locale, 'loadingSubReplies')}
            </div>
          ) : rev.subs.length === 0 ? (
            <div style={{ fontSize: '0.8846rem', color: 'var(--text-muted)' }}>
              {t(locale, 'noSubRepliesPublic')}
            </div>
          ) : (
            rev.subs.map((sub) => {
              const subAvatar = sanitizeAssetUrl(sub.avatarUrl || avatarByUid.get(sub.uid));
              return (
                <div
                  key={sub.replyId}
                  style={{
                    padding: '6px 9px',
                    borderRadius: 5,
                    background: 'var(--bg-surface)',
                    fontSize: '0.9231rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2, flexWrap: 'wrap' }}>
                    {showAvatar && subAvatar && (
                      <img
                        src={subAvatar}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        style={{ width: 16, height: 16, borderRadius: '50%', objectFit: 'cover' }}
                      />
                    )}
                    <bdi className="mci-nickname mci-selectable" style={{ fontWeight: 600 }}>
                      {sub.userName || t(locale, 'anonymousPlayer')}
                    </bdi>
                    {creatorUid && sub.uid === creatorUid && (
                      <span className="mci-pill-badge mci-pill-info" style={{ fontSize: '0.7308rem', padding: '0 5px' }}>
                        {t(locale, 'authorBadge')}
                      </span>
                    )}
                    {sub.replyToUserName && (
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.8846rem' }}>
                        {t(locale, 'replyToLabel')}{' '}
                        <bdi className="mci-nickname" style={{ fontWeight: 600 }}>
                          @{sub.replyToUserName}
                        </bdi>
                      </span>
                    )}
                    <span className="tnum" style={{ fontSize: '0.8462rem', color: 'var(--text-muted)' }}>
                      {sub.createdTimeStr || sub.createdDate} · {t(locale, 'likesLabel')} {sub.likeCount}
                    </span>
                  </div>
                  <div className="mci-selectable" style={{ color: 'var(--text-primary)', lineHeight: 1.45 }}>
                    {sub.content}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

export const StageDetailPage: React.FC<StageDetailPageProps> = ({
  snapshot,
  stageId,
  initialMetric,
  rangeDays,
  theme,
  locale,
  isPinned = false,
  onTogglePin,
  onBack,
  onRefresh,
}) => {
  const stage = snapshot.stages.find((s) => s.stageId === stageId);
  const accountKey = snapshot.activeAccount?.accountKey ?? '';
  const region = snapshot.activeAccount?.region ?? 'cn_gf01';
  const creatorUid = snapshot.activeAccount?.uid ?? '';
  const showIp = snapshot.settings.showReviewerIp ?? false;
  const showAvatar = snapshot.settings.showReviewerAvatar ?? false;
  const showDeltaBars = snapshot.settings.showDailyDeltaBars ?? false;
  const showVersionBands = snapshot.settings.showVersionBands ?? false;

  const toggleSetting = async (patch: Partial<DashboardSnapshot['settings']>) => {
    await sendRuntimeMessage({ type: 'SET_SETTINGS', patch });
    await onRefresh();
  };

  const [activeMetric, setActiveMetric] = useState<string>(() =>
    initialMetric && STAGE_TREND_KEYS.includes(initialMetric as (typeof STAGE_TREND_KEYS)[number])
      ? initialMetric
      : STAGE_TREND_KEYS[0]
  );

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
  }, [stageId]);

  useEffect(() => {
    if (
      initialMetric &&
      STAGE_TREND_KEYS.includes(initialMetric as (typeof STAGE_TREND_KEYS)[number])
    ) {
      setActiveMetric(initialMetric);
    }
  }, [initialMetric]);

  const [reviewsBundle, setReviewsBundle] = useState<StageReviewsBundle | null>(null);
  const [syncingReviews, setSyncingReviews] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewStatusMsg, setReviewStatusMsg] = useState<string | null>(null);
  const [reviewCooldownUntil, setReviewCooldownUntil] = useState<number | null>(null);
  const [reviewCooldownTick, setReviewCooldownTick] = useState<number>(0);

  const [updateLog, setUpdateLog] = useState<StageUpdateLogRecord | null>(null);
  const [syncingUpdateLog, setSyncingUpdateLog] = useState(false);
  const [updateLogOpen, setUpdateLogOpen] = useState(false);
  const [expandedLogVersions, setExpandedLogVersions] = useState<Set<string>>(() => new Set());
  const [showUpdateMarkers, setShowUpdateMarkers] = useState(true);

  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const [pinnedDate, setPinnedDate] = useState<string | null>(null);
  const [includeLagWindow, setIncludeLagWindow] = useState(true);

  const [hideTemplates, setHideTemplates] = useState(true);
  const [sentimentFilter, setSentimentFilter] = useState<'all' | 'good' | 'bad'>('all');
  const [bookmarkFilter, setBookmarkFilter] = useState<'all' | 'starred' | ReviewBookmarkStatus>('all');
  const [bookmarksMap, setBookmarksMap] = useState<Map<string, ReviewBookmarkRecord>>(() => new Map());
  const [reviewQuery, setReviewQuery] = useState('');

  const stageUpdateMarkers = useMemo<ChartEventMarker[]>(() => {
    const logs = updateLog?.logs ?? [];
    const out: ChartEventMarker[] = [];
    for (const item of logs) {
      const pubSec = item.publishedAt > 1e12 ? Math.floor(item.publishedAt / 1000) : item.publishedAt;
      const date =
        item.publishedDate ||
        (pubSec > 0 ? formatUnixToDateAndTime(pubSec, region).date : '');
      if (!date) continue;
      out.push({
        date,
        label: item.version || item.title || date,
        detail: item.title,
      });
    }
    return out;
  }, [updateLog?.logs, region]);

  const updateSentimentBuckets = useMemo(
    () =>
      computeSentimentByStageUpdate(
        reviewsBundle?.reviews ?? [],
        updateLog?.logs ?? [],
        region
      ),
    [reviewsBundle?.reviews, updateLog?.logs, region]
  );

  const loadReviews = useCallback(async () => {
    if (!accountKey) return;
    const [revRes, logRes, bmRes] = await Promise.all([
      sendRuntimeMessage<StageReviewsBundle>({
        type: 'GET_STAGE_REVIEWS',
        accountKey,
        stageId,
      }),
      sendRuntimeMessage<StageUpdateLogRecord | null>({
        type: 'GET_STAGE_UPDATE_LOG',
        accountKey,
        stageId,
      }),
      sendRuntimeMessage<ReviewBookmarkRecord[]>({
        type: 'GET_STAGE_BOOKMARKS',
        accountKey,
        stageId,
      }),
    ]);
    if (revRes.ok && revRes.data) setReviewsBundle(revRes.data);
    if (logRes.ok && logRes.data) setUpdateLog(logRes.data);
    if (bmRes.ok && Array.isArray(bmRes.data)) {
      const m = new Map<string, ReviewBookmarkRecord>();
      for (const b of bmRes.data) m.set(b.replyId, b);
      setBookmarksMap(m);
    }
  }, [accountKey, stageId]);

  const handleSaveBookmark = useCallback(
    async (replyId: string, status: ReviewBookmarkStatus, note: string) => {
      if (!accountKey) return;
      const id = `${accountKey}:${stageId}:${replyId}`;
      const now = Date.now();
      const existing = bookmarksMap.get(replyId);
      const bookmark: ReviewBookmarkRecord = {
        id,
        accountKey,
        stageId,
        replyId,
        status,
        note: note.trim() || undefined,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      };
      const res = await sendRuntimeMessage({
        type: 'SET_REVIEW_BOOKMARK',
        bookmark,
      });
      if (res.ok) {
        setBookmarksMap((prev) => {
          const next = new Map(prev);
          next.set(replyId, bookmark);
          return next;
        });
      }
    },
    [accountKey, stageId, bookmarksMap]
  );

  const handleDeleteBookmark = useCallback(
    async (replyId: string) => {
      if (!accountKey) return;
      const bookmarkId = `${accountKey}:${stageId}:${replyId}`;
      const res = await sendRuntimeMessage({
        type: 'DELETE_REVIEW_BOOKMARK',
        bookmarkId,
      });
      if (res.ok) {
        setBookmarksMap((prev) => {
          const next = new Map(prev);
          next.delete(replyId);
          return next;
        });
      }
    },
    [accountKey, stageId]
  );

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  useEffect(() => {
    if (!reviewStatusMsg) return;
    const timer = setTimeout(() => setReviewStatusMsg(null), 3200);
    return () => clearTimeout(timer);
  }, [reviewStatusMsg]);

  useEffect(() => {
    if (!reviewCooldownUntil) return;
    setReviewCooldownTick(Date.now());
    const id = setInterval(() => {
      const now = Date.now();
      if (now >= reviewCooldownUntil) {
        setReviewCooldownUntil(null);
      } else {
        setReviewCooldownTick(now);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [reviewCooldownUntil]);

  const handleSyncReviews = async (forceFull = false) => {
    if (!accountKey) return;
    setSyncingReviews(true);
    setReviewError(null);
    setReviewStatusMsg(null);
    setReviewCooldownUntil(null);
    const res = await sendRuntimeMessage<StageReviewsBundle>({
      type: 'SYNC_STAGE_REVIEWS',
      accountKey,
      stageId,
      region,
      forceFull,
    });
    setSyncingReviews(false);
    if (res.ok && res.data) {
      setReviewsBundle(res.data);
      if (res.noChange) {
        setReviewStatusMsg(t(locale, 'syncNoChange'));
      }
    } else if (res.cooldownUntil && res.cooldownUntil > Date.now()) {
      setReviewCooldownUntil(res.cooldownUntil);
    } else {
      setReviewError(t(locale, 'syncFailed'));
    }
  };

  const avatarByUid = useMemo(() => {
    const map = new Map<string, string>();
    for (const acc of snapshot.accounts) {
      if (acc.uid && acc.avatarUrl) map.set(acc.uid, acc.avatarUrl);
    }
    for (const r of reviewsBundle?.reviews ?? []) {
      if (r.uid && r.avatarUrl) map.set(r.uid, r.avatarUrl);
      for (const s of r.subs) {
        if (s.uid && s.avatarUrl) map.set(s.uid, s.avatarUrl);
      }
    }
    return map;
  }, [snapshot.accounts, reviewsBundle]);

  const handleSubsLoaded = useCallback((reviewId: string, subs: StageSubReply[]) => {
    setReviewsBundle((prev) =>
      prev
        ? {
            ...prev,
            reviews: prev.reviews.map((r) => (r.id === reviewId ? { ...r, subs } : r)),
          }
        : prev
    );
  }, []);

  const toggleVersionLog = (key: string) => {
    setExpandedLogVersions((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSyncUpdateLog = async () => {
    if (!accountKey) return;
    setSyncingUpdateLog(true);
    const res = await sendRuntimeMessage<StageUpdateLogRecord>({
      type: 'SYNC_STAGE_UPDATE_LOG',
      accountKey,
      stageId,
      region,
    });
    setSyncingUpdateLog(false);
    if (res.ok && res.data) {
      setUpdateLog(res.data);
      setUpdateLogOpen(true);
    }
  };

  const stageDays = useMemo(() => {
    const all = snapshot.dailyStage.filter((d) => d.stageId === stageId);
    if (rangeDays === 'all') return all;
    return all.slice(-rangeDays);
  }, [snapshot.dailyStage, stageId, rangeDays]);

  const dates = useMemo(() => stageDays.map((d) => d.date), [stageDays]);
  const values = useMemo(
    () =>
      stageDays.map((d) => {
        const fmt = formatMetricPoint(d.metrics[activeMetric], locale);
        return fmt.isInvalid ? null : fmt.numericValue;
      }),
    [stageDays, activeMetric, locale]
  );
  const deltas = useMemo(
    () =>
      stageDays.map((d) => {
        const fmt = formatMetricPoint(d.metrics[activeMetric], locale);
        return fmt.isInvalid ? null : fmt.numericDelta;
      }),
    [stageDays, activeMetric, locale]
  );

  const isReviewsTrend = activeMetric === 'METRIC_STAGE_TYPE_REVIEW_TOTAL';
  const isPercentMetric =
    activeMetric === 'METRIC_STAGE_TYPE_GOOD_RATE' ||
    activeMetric === 'METRIC_STAGE_TYPE_COVER_CLICK_RATE';

  const activeFocusDate = useMemo(() => {
    if (pinnedDate) return pinnedDate;
    if (hoverDate) return hoverDate;
    return dates[dates.length - 1] ?? null;
  }, [pinnedDate, hoverDate, dates]);

  const templateSet = useMemo(
    () => new Set(reviewsBundle?.templateContents ?? []),
    [reviewsBundle]
  );

  const dayReviews = useMemo(() => {
    if (!reviewsBundle || !activeFocusDate) return [];
    const allowedDates = includeLagWindow
      ? new Set([addDays(activeFocusDate, -1), activeFocusDate, addDays(activeFocusDate, 1)])
      : new Set([activeFocusDate]);
    return reviewsBundle.reviews.filter((r) => {
      if (!allowedDates.has(r.createdDate)) return false;
      if (hideTemplates && templateSet.has(r.content.trim())) return false;
      return true;
    });
  }, [reviewsBundle, activeFocusDate, includeLagWindow, hideTemplates, templateSet]);

  const filteredArchiveReviews = useMemo(() => {
    if (!reviewsBundle) return [];
    const q = reviewQuery.trim().toLowerCase();
    return reviewsBundle.reviews.filter((r) => {
      if (hideTemplates && templateSet.has(r.content.trim())) return false;
      if (sentimentFilter === 'good' && !r.isRecommend) return false;
      if (sentimentFilter === 'bad' && r.isRecommend) return false;
      if (bookmarkFilter !== 'all') {
        const bm = bookmarksMap.get(r.replyId);
        if (bookmarkFilter === 'starred') {
          if (!bm) return false;
        } else if (bm?.status !== bookmarkFilter) {
          return false;
        }
      }
      if (
        q &&
        !r.content.toLowerCase().includes(q) &&
        !r.userName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [reviewsBundle, hideTemplates, templateSet, sentimentFilter, bookmarkFilter, bookmarksMap, reviewQuery]);

  const distOption = useMemo(() => {
    const palette = getChartPalette(theme);
    const dist = stage?.durationDistribution ?? [];
    return {
      grid: { left: 16, right: 16, top: 18, bottom: 28, containLabel: true },
      tooltip: {
        trigger: 'axis',
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.tooltipText, fontSize: 12 },
      },
      xAxis: {
        type: 'category',
        data: dist.map((d) => d.label),
        axisLabel: { color: palette.text, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        axisLabel: { color: palette.text, fontSize: 11 },
        splitLine: { lineStyle: { color: palette.grid } },
      },
      series: [
        {
          id: 'stage-dist',
          type: 'bar',
          data: dist.map((d) => d.value),
          barMaxWidth: 32,
          itemStyle: { color: palette.accent, borderRadius: [3, 3, 0, 0] },
        },
      ],
    };
  }, [stage, theme]);

  if (!stage) {
    return (
      <div className="mci-panel" style={{ padding: 24 }}>
        <button type="button" className="mci-btn" onClick={onBack}>
          <ArrowLeft size={14} /> {t(locale, 'btnBack')}
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Stage Header with Shared-Element View Transition (3 clean anchors) & Official Links */}
      <div
        className="mci-panel"
        style={{
          padding: '14px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          viewTransitionName: 'mci-vt-frame',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <button type="button" className="mci-btn" onClick={onBack}>
            <ArrowLeft size={14} /> {t(locale, 'btnBack')}
          </button>
          <div style={{ viewTransitionName: 'mci-vt-cover' }}>
            <StageCover coverUrl={stage.coverUrl} stageName={stage.stageName} width={96} height={54} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.2692rem', fontWeight: 700, viewTransitionName: 'mci-vt-name' }}>
              {stage.stageName}
            </h2>
            <div className="tnum" style={{ fontSize: '0.9231rem', color: 'var(--text-muted)', marginTop: 2 }}>
              <span className="mci-selectable">ID: {stage.stageId}</span> ·{' '}
              {(stage.firstOnlineTime || stage.latestOnlineTime) && (
                <>
                  <span>
                    {formatUnixTimestamp(stage.firstOnlineTime ?? stage.latestOnlineTime, region)}
                  </span>
                  {' · '}
                </>
              )}
              {t(locale, 'archivedDays', { count: stageDays.length })}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <a
            href={getOfficialStageDetailUrl(stage.stageId, region)}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              color: 'var(--accent)',
              fontSize: '0.9615rem',
              fontWeight: 500,
              textDecoration: 'underline',
              textUnderlineOffset: 3,
            }}
          >
            {t(locale, 'officialStageLink')}
            <ExternalLink size={12} />
          </a>
          <a
            href={getOfficialUpdateLogUrl(stage.stageId, region)}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              color: 'var(--accent)',
              fontSize: '0.9615rem',
              fontWeight: 500,
              textDecoration: 'underline',
              textUnderlineOffset: 3,
            }}
          >
            {t(locale, 'officialUpdateLogLink')}
            <ExternalLink size={12} />
          </a>
          {onTogglePin && (
            <button
              type="button"
              className="mci-btn"
              onClick={onTogglePin}
              style={{
                borderColor: isPinned ? 'var(--accent-border)' : undefined,
                background: isPinned ? 'var(--accent-soft)' : undefined,
                color: isPinned ? 'var(--accent)' : undefined,
              }}
            >
              {isPinned ? <PinOff size={13} /> : <Pin size={13} />}
              {isPinned ? t(locale, 'unpinStage') : t(locale, 'pinStage')}
            </button>
          )}
          <button
            type="button"
            className="mci-btn"
            disabled={syncingReviews}
            onClick={(e) => void handleSyncReviews(e.shiftKey)}
          >
            <RefreshCw size={13} className={syncingReviews ? 'mci-spin' : ''} />
            {syncingReviews ? t(locale, 'syncingReviews') : t(locale, 'syncReviews')}
          </button>
        </div>
      </div>

      {reviewCooldownUntil && reviewCooldownUntil > (reviewCooldownTick || Date.now()) ? (
        <div
          className="tnum"
          style={{
            padding: '8px 12px',
            borderRadius: 6,
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
            fontSize: '0.9231rem',
            fontWeight: 600,
          }}
        >
          {t(locale, 'syncCooldownRemaining', {
            sec: Math.max(1, Math.ceil((reviewCooldownUntil - (reviewCooldownTick || Date.now())) / 1000)),
          })}
        </div>
      ) : reviewError ? (
        <div
          style={{
            padding: '8px 12px',
            borderRadius: 6,
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
            fontSize: '0.9231rem',
          }}
        >
          {reviewError}
        </div>
      ) : reviewStatusMsg ? (
        <div
          style={{
            padding: '8px 12px',
            borderRadius: 6,
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
            fontSize: '0.9231rem',
            fontWeight: 600,
          }}
        >
          {reviewStatusMsg}
        </div>
      ) : null}

      {/* KPI Row */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
          gap: 10,
        }}
      >
        {[
          'METRIC_STAGE_TYPE_STAGE_HOT_SCORE',
          'METRIC_STAGE_TYPE_AVG_TIME',
          'METRIC_STAGE_TYPE_GOOD_RATE',
          'METRIC_STAGE_TYPE_COVER_CLICK_RATE',
          'METRIC_STAGE_TYPE_REVIEW_TOTAL',
          'METRIC_STAGE_TYPE_ACTIVE_SCORE',
          'METRIC_STAGE_TYPE_LAST_VERSION_ACTIVE_SCORE',
        ].map((k) => {
          const fmt = formatMetricPoint(stage.latestStats[k], locale);
          return (
            <div key={k} className="mci-panel" style={{ padding: '10px 12px' }}>
              <div style={{ fontSize: '0.8846rem', color: 'var(--text-muted)', marginBottom: 4 }}>
                {getStageMetricLabel(k, locale)}
              </div>
              <div className="tnum" style={{ fontSize: '1.3462rem', fontWeight: 700 }}>
                {fmt.exactDisplay}
              </div>
              <div style={{ marginTop: 2 }}>
                <DeltaValue
                  delta={fmt.numericDelta}
                  display={fmt.exactDeltaDisplay}
                  prefix={t(locale, 'subscriberDailyDelta')}
                  fontSize={11.5}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Universal Interactive Trend Chart + Below-Chart Selected-Date Review Preview */}
      <section className="mci-panel" style={{ padding: 16 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: 12,
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1.0769rem', fontWeight: 700 }}>
            {getStageMetricLabel(activeMetric, locale)} · {t(locale, 'historicalTrendTitle')}
          </h3>
          <div className="mci-segmented">
            {STAGE_TREND_KEYS.map((k) => (
              <button
                key={k}
                type="button"
                className={`mci-seg-btn ${activeMetric === k ? 'active' : ''}`}
                onClick={() => setActiveMetric(k)}
              >
                {getStageMetricLabel(k, locale)}
              </button>
            ))}
          </div>
        </div>

        <InteractiveTrendChart
          title={getStageMetricLabel(activeMetric, locale)}
          seriesName={getStageMetricLabel(activeMetric, locale)}
          dates={dates}
          values={values}
          deltas={deltas}
          theme={theme}
          locale={locale}
          height={300}
          valueSuffix={isPercentMetric ? '%' : ''}
          showDeltaBars={showDeltaBars}
          onToggleDeltaBars={(v) => void toggleSetting({ showDailyDeltaBars: v })}
          showVersionBands={showVersionBands}
          onToggleVersionBands={(v) => void toggleSetting({ showVersionBands: v })}
          eventMarkers={stageUpdateMarkers}
          showEventMarkers={showUpdateMarkers}
          onToggleEventMarkers={setShowUpdateMarkers}
          pinnedDate={pinnedDate}
          onPinnedDateChange={setPinnedDate}
          onHoverDate={setHoverDate}
        />

        {isReviewsTrend && (
          <div
            className="mci-panel"
            style={{
              marginTop: 14,
              padding: 14,
              background: 'var(--bg-surface)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 8,
                paddingBottom: 10,
                borderBottom: '1px solid var(--border-subtle)',
                marginBottom: 10,
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <MessageSquare size={14} color="var(--accent)" />
                  <span>{t(locale, 'reviewsOnDate')}</span>
                  {activeFocusDate && (
                    <span className="tnum" style={{ color: 'var(--accent)' }}>
                      {activeFocusDate}
                    </span>
                  )}
                  <span className="tnum" style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: '0.9231rem' }}>
                    ({dayReviews.length})
                  </span>
                </div>
                <div style={{ fontSize: '0.8846rem', color: 'var(--text-muted)', marginTop: 2 }}>
                  {t(locale, 'lagExplain')}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.9231rem', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={includeLagWindow}
                    onChange={(e) => setIncludeLagWindow(e.target.checked)}
                    style={{ accentColor: 'var(--accent)' }}
                  />
                  {t(locale, 'includeLagWindow')}
                </label>
                {pinnedDate && (
                  <button
                    type="button"
                    className="mci-btn"
                    style={{ padding: '3px 9px', fontSize: '0.8846rem' }}
                    onClick={() => setPinnedDate(null)}
                  >
                    <Pin size={11} /> {t(locale, 'unpin')}
                  </button>
                )}
              </div>
            </div>

            {updateSentimentBuckets.length > 0 && (
          <div
            style={{
              marginBottom: 12,
              padding: '9px 11px',
              borderRadius: 6,
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-subtle)',
            }}
          >
            <div
              style={{
                fontSize: '0.8462rem',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginBottom: 6,
              }}
            >
              {t(locale, 'stageUpdateSentimentTitle')}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {updateSentimentBuckets.map((b) => (
                <div
                  key={b.key}
                  style={{
                    padding: '5px 9px',
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-surface)',
                    fontSize: '0.8462rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    {b.version || t(locale, 'stageUpdatePreRelease')}
                  </span>
                  {b.startDate && (
                    <span className="tnum" style={{ color: 'var(--text-muted)', fontSize: '0.7692rem' }}>
                      {b.startDate}
                    </span>
                  )}
                  <span className="tnum" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                    {b.goodRate.toFixed(1)}%
                  </span>
                  <span className="tnum" style={{ color: 'var(--text-muted)', fontSize: '0.7692rem' }}>
                    ({b.good}/{b.total})
                  </span>
                  {b.deltaFromPrev !== null && Math.abs(b.deltaFromPrev) >= 0.05 && (
                    <DeltaValue
                      delta={b.deltaFromPrev}
                      display={`${b.deltaFromPrev >= 0 ? '+' : ''}${b.deltaFromPrev.toFixed(1)}%`}
                      fontSize={10.5}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {!reviewsBundle || reviewsBundle.reviews.length === 0 ? (
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
                {t(locale, 'syncReviews')}
              </div>
            ) : dayReviews.length === 0 ? (
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
                {t(locale, 'noReviewsOnDate')}
              </div>
            ) : (
                <div
                  className="mci-scroll-list"
                  style={{
                    maxHeight: 340,
                    overflowY: 'auto',
                  }}
                >
                  {dayReviews.map((rev) => (
                    <ReviewItemCard
                      key={rev.id}
                      rev={rev}
                      stageId={stageId}
                      region={region}
                      accountKey={accountKey}
                      creatorUid={creatorUid}
                      avatarByUid={avatarByUid}
                      locale={locale}
                      showIp={showIp}
                      showAvatar={showAvatar}
                      bookmark={bookmarksMap.get(rev.replyId)}
                      onSaveBookmark={handleSaveBookmark}
                      onDeleteBookmark={handleDeleteBookmark}
                      onSubsLoaded={handleSubsLoaded}
                    />
                  ))}
                </div>
            )}
          </div>
        )}
      </section>

      {stage.durationDistribution && stage.durationDistribution.length > 0 && (
        <section className="mci-panel" style={{ padding: 16 }}>
          <h3 style={{ margin: '0 0 10px', fontSize: '1.0769rem', fontWeight: 700 }}>
            {t(locale, 'durationDistTitle')}
          </h3>
          <EChart option={distOption} height={220} theme={theme} />
        </section>
      )}

      {/* Stage Update Log Section: placed BEFORE Reviews Archive & double-collapsed by default (#12) */}
      <section className="mci-panel" style={{ padding: '12px 16px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <button
            type="button"
            title={t(locale, 'updateLogShiftHint')}
            onClick={(e) => {
              if (e.shiftKey) {
                setUpdateLogOpen(true);
                if (updateLog && updateLog.logs.length > 0) {
                  const allNonEmpty = new Set<string>();
                  updateLog.logs.forEach((it, i) => {
                    const hasBody = it.hasContent ?? Boolean(it.content?.trim());
                    if (hasBody) allNonEmpty.add(`${it.version}-${i}`);
                  });
                  setExpandedLogVersions(allNonEmpty);
                }
              } else {
                setUpdateLogOpen((v) => !v);
              }
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              border: 'none',
              background: 'transparent',
              padding: 0,
              cursor: 'pointer',
              color: 'var(--text-primary)',
              fontSize: '1.1154rem',
              fontWeight: 700,
            }}
          >
            {updateLogOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            <History size={15} />
            <span>{t(locale, 'updateLogTitle')}</span>
            {updateLog && updateLog.logs.length > 0 && (
              <span className="tnum" style={{ fontSize: '0.9231rem', fontWeight: 500, color: 'var(--text-muted)' }}>
                ({updateLog.logs.length})
              </span>
            )}
          </button>

          <button
            type="button"
            className="mci-btn"
            disabled={syncingUpdateLog}
            onClick={() => void handleSyncUpdateLog()}
          >
            <RefreshCw size={12} className={syncingUpdateLog ? 'mci-spin' : ''} />
            {syncingUpdateLog ? t(locale, 'fetchingUpdateLog') : t(locale, 'fetchUpdateLog')}
          </button>
        </div>

        {updateLogOpen && (
          <div style={{ marginTop: 12 }}>
            {!updateLog ? (
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
                {t(locale, 'fetchUpdateLog')}
              </div>
            ) : updateLog.logs.length === 0 ? (
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
                {updateLog.sourceNote || '-'}
              </div>
            ) : (
              <div className="mci-scroll-list" style={{ maxHeight: 420, overflowY: 'auto' }}>
                {updateLog.logs.map((item, idx) => {
                  const key = `${item.version}-${idx}`;
                  const hasBody = item.hasContent ?? Boolean(item.content?.trim());
                  const isOpen = hasBody && expandedLogVersions.has(key);
                  return (
                    <div
                      key={key}
                      style={{
                        borderRadius: 6,
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border-subtle)',
                        marginBottom: 7,
                        overflow: 'hidden',
                      }}
                    >
                      {hasBody ? (
                        <button
                          type="button"
                          onClick={() => toggleVersionLog(key)}
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '8px 12px',
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                            textAlign: 'left',
                            fontSize: '0.9615rem',
                            fontWeight: 700,
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            <span>{item.version} {item.title}</span>
                          </span>
                          {item.publishedDate && (
                            <span className="tnum" style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: '0.8846rem' }}>
                              {item.publishedDate}
                            </span>
                          )}
                        </button>
                      ) : (
                        <div
                          style={{
                            width: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '8px 12px',
                            color: 'var(--text-secondary)',
                            fontSize: '0.9615rem',
                            fontWeight: 600,
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                            <span>{item.version} {item.title}</span>
                            <span style={{ fontSize: '0.8462rem', fontWeight: 400, color: 'var(--text-muted)' }}>
                              ({t(locale, 'updateLogNoDescTag')})
                            </span>
                          </span>
                          {item.publishedDate && (
                            <span className="tnum" style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: '0.8846rem' }}>
                              {item.publishedDate}
                            </span>
                          )}
                        </div>
                      )}
                      {isOpen && (
                        <div
                          className="mci-selectable"
                          style={{
                            padding: '0 12px 10px 31px',
                            fontSize: '0.9615rem',
                            whiteSpace: 'pre-wrap',
                            lineHeight: 1.55,
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {item.content}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Full On-Demand Reviews Archive Section */}
      <section className="mci-panel" style={{ padding: 16 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: '1.1154rem', fontWeight: 700 }}>
              {t(locale, 'archiveReviewsTitle')} ({filteredArchiveReviews.length})
            </h3>
            {reviewsBundle?.meta && (
              <span
                className={`mci-pill-badge ${
                  reviewsBundle.meta.passed ? 'mci-pill-exact' : 'mci-pill-warning'
                }`}
              >
                <CheckCircle2 size={11} />
                {reviewsBundle.meta.fetchedCount}/{reviewsBundle.meta.totalExpected} ·{' '}
                {reviewsBundle.meta.passed
                  ? t(locale, 'integrityPassed')
                  : t(locale, 'integrityDegraded')}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="mci-segmented">
              {(
                [
                  { id: 'all', label: t(locale, 'bookmarkAll') },
                  { id: 'starred', label: t(locale, 'bookmarkStarred') },
                  { id: 'todo', label: t(locale, 'bookmarkTodo') },
                  { id: 'done', label: t(locale, 'bookmarkDone') },
                  { id: 'reference', label: t(locale, 'bookmarkRef') },
                ] as const
              ).map((bf) => (
                <button
                  key={bf.id}
                  type="button"
                  className={`mci-seg-btn ${bookmarkFilter === bf.id ? 'active' : ''}`}
                  style={{ padding: '2px 8px', fontSize: '0.8846rem' }}
                  onClick={() => setBookmarkFilter(bf.id)}
                >
                  {bf.label}
                </button>
              ))}
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.9231rem', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={hideTemplates}
                onChange={(e) => setHideTemplates(e.target.checked)}
                style={{ accentColor: 'var(--accent)' }}
              />
              {t(locale, 'hideTemplates')}
            </label>
            <CustomSelect
              compact
              align="right"
              value={sentimentFilter}
              options={[
                { value: 'all', label: t(locale, 'allReviews') },
                { value: 'good', label: t(locale, 'recommendedOnly') },
                { value: 'bad', label: t(locale, 'notRecommendedOnly') },
              ]}
              onChange={(v) => setSentimentFilter(v as 'all' | 'good' | 'bad')}
            />
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Search size={13} color="var(--text-muted)" />
              <input
                type="text"
                className="mci-input"
                style={{ width: 190 }}
                placeholder={t(locale, 'searchReviewsPlaceholder')}
                value={reviewQuery}
                onChange={(e) => setReviewQuery(e.target.value)}
              />
            </div>
          </div>
        </div>

        {updateSentimentBuckets.length > 0 && (
          <div
            style={{
              marginBottom: 12,
              padding: '9px 11px',
              borderRadius: 6,
              border: '1px solid var(--border-subtle)',
              background: 'var(--bg-subtle)',
            }}
          >
            <div
              style={{
                fontSize: '0.8462rem',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginBottom: 6,
              }}
            >
              {t(locale, 'stageUpdateSentimentTitle')}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {updateSentimentBuckets.map((b) => (
                <div
                  key={b.key}
                  style={{
                    padding: '5px 9px',
                    borderRadius: 6,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-surface)',
                    fontSize: '0.8462rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    {b.version || t(locale, 'stageUpdatePreRelease')}
                  </span>
                  {b.startDate && (
                    <span className="tnum" style={{ color: 'var(--text-muted)', fontSize: '0.7692rem' }}>
                      {b.startDate}
                    </span>
                  )}
                  <span className="tnum" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                    {b.goodRate.toFixed(1)}%
                  </span>
                  <span className="tnum" style={{ color: 'var(--text-muted)', fontSize: '0.7692rem' }}>
                    ({b.good}/{b.total})
                  </span>
                  {b.deltaFromPrev !== null && Math.abs(b.deltaFromPrev) >= 0.05 && (
                    <DeltaValue
                      delta={b.deltaFromPrev}
                      display={`${b.deltaFromPrev >= 0 ? '+' : ''}${b.deltaFromPrev.toFixed(1)}%`}
                      fontSize={10.5}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {!reviewsBundle || reviewsBundle.reviews.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '0.9615rem', padding: '12px 0' }}>
            {t(locale, 'syncReviews')}
          </div>
        ) : (
          <div
            className="mci-scroll-list"
            style={{ maxHeight: 520, overflowY: 'auto' }}
          >
            {filteredArchiveReviews.slice(0, 100).map((rev) => (
              <ReviewItemCard
                key={rev.id}
                rev={rev}
                stageId={stageId}
                region={region}
                accountKey={accountKey}
                creatorUid={creatorUid}
                avatarByUid={avatarByUid}
                locale={locale}
                showIp={showIp}
                showAvatar={showAvatar}
                bookmark={bookmarksMap.get(rev.replyId)}
                onSaveBookmark={handleSaveBookmark}
                onDeleteBookmark={handleDeleteBookmark}
                onSubsLoaded={handleSubsLoaded}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
