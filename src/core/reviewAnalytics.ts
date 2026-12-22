import { formatUnixToDateAndTime } from './reviewsClient';
import type { StageReviewRecord, StageUpdateLogItem } from './types';

export interface UpdateSentimentBucket {
  key: string;
  version: string;
  startDate: string;
  total: number;
  good: number;
  bad: number;
  goodRate: number;
  deltaFromPrev: number | null;
}

function toSec(ts: number): number {
  return ts > 1e12 ? Math.floor(ts / 1000) : ts;
}

export function computeSentimentByStageUpdate(
  reviews: StageReviewRecord[],
  updateItems: StageUpdateLogItem[],
  region = 'cn_gf01'
): UpdateSentimentBucket[] {
  if (reviews.length === 0 || updateItems.length === 0) return [];

  const validUpdates = [...updateItems]
    .filter((u) => Number.isFinite(u.publishedAt) && u.publishedAt > 0)
    .sort((a, b) => toSec(a.publishedAt) - toSec(b.publishedAt));

  if (validUpdates.length === 0) return [];

  type RawBucket = {
    key: string;
    version: string;
    startDate: string;
    good: number;
    bad: number;
  };

  const preBucket: RawBucket = {
    key: '__pre__',
    version: '',
    startDate: '',
    good: 0,
    bad: 0,
  };

  const buckets: RawBucket[] = validUpdates.map((u, idx) => {
    const pubSec = toSec(u.publishedAt);
    return {
      key: `${u.version || 'v'}:${pubSec}:${idx}`,
      version: u.version || `#${idx + 1}`,
      startDate: u.publishedDate || formatUnixToDateAndTime(pubSec, region).date,
      good: 0,
      bad: 0,
    };
  });

  for (const rev of reviews) {
    if (!Number.isFinite(rev.createdTs) || rev.createdTs <= 0) continue;
    const revSec = toSec(rev.createdTs);
    let targetIdx = -1;
    for (let i = 0; i < validUpdates.length; i += 1) {
      if (revSec >= toSec(validUpdates[i].publishedAt)) {
        targetIdx = i;
      } else {
        break;
      }
    }
    const target = targetIdx >= 0 ? buckets[targetIdx] : preBucket;
    if (rev.isRecommend) target.good += 1;
    else target.bad += 1;
  }

  const chronological = [preBucket, ...buckets].filter((b) => b.good + b.bad > 0);
  if (chronological.length === 0) return [];

  const withRates: UpdateSentimentBucket[] = chronological.map((b, idx) => {
    const total = b.good + b.bad;
    const goodRate = (b.good / total) * 100;
    const prev = idx > 0 ? chronological[idx - 1] : null;
    const prevRate = prev ? (prev.good / (prev.good + prev.bad)) * 100 : null;
    return {
      key: b.key,
      version: b.version,
      startDate: b.startDate,
      total,
      good: b.good,
      bad: b.bad,
      goodRate,
      deltaFromPrev: prevRate !== null ? goodRate - prevRate : null,
    };
  });

  return withRates.reverse();
}
