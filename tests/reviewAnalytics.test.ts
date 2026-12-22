import { describe, expect, it } from 'vitest';
import { computeSentimentByStageUpdate } from '../src/core/reviewAnalytics';
import type { StageReviewRecord, StageUpdateLogItem } from '../src/core/types';

function makeReview(id: string, createdTs: number, isRecommend: boolean): StageReviewRecord {
  return {
    id,
    accountKey: 'cn_gf01:1000',
    stageId: '2000',
    replyId: id,
    floorId: Number(id),
    uid: 'u1',
    userName: 'tester',
    ipRegion: '',
    isOwner: false,
    content: 'ok',
    isRecommend,
    createdTs,
    createdDate: '2026-12-01',
    createdTimeStr: '2026-12-01 10:00:00',
    likeCount: 0,
    replyCount: 0,
    subs: [],
  };
}

describe('computeSentimentByStageUpdate', () => {
  it('partitions reviews by update timestamps and computes good-rate deltas', () => {
    const updates: StageUpdateLogItem[] = [
      {
        version: 'v1.0',
        title: 'init',
        content: 'init',
        publishedAt: 1764547200,
        publishedDate: '2025-12-01',
      },
      {
        version: 'v1.1',
        title: 'fix',
        content: 'fix',
        publishedAt: 1765324800,
        publishedDate: '2025-12-10',
      },
    ];
    const reviews: StageReviewRecord[] = [
      makeReview('1', 1764400000, true), // pre-v1.0: 1/1 = 100%
      makeReview('2', 1764600000, true), // v1.0: 1/2 = 50%
      makeReview('3', 1764700000, false),
      makeReview('4', 1765400000, true), // v1.1: 3/3 = 100%
      makeReview('5', 1765400100, true),
      makeReview('6', 1765400200, true),
    ];

    const buckets = computeSentimentByStageUpdate(reviews, updates, 'cn_gf01');
    expect(buckets).toHaveLength(3);
    expect(buckets[0].version).toBe('v1.1');
    expect(buckets[0].good).toBe(3);
    expect(buckets[0].goodRate).toBeCloseTo(100);
    expect(buckets[0].deltaFromPrev).toBeCloseTo(50);

    expect(buckets[1].version).toBe('v1.0');
    expect(buckets[1].goodRate).toBeCloseTo(50);
    expect(buckets[1].deltaFromPrev).toBeCloseTo(-50);

    expect(buckets[2].key).toBe('__pre__');
    expect(buckets[2].goodRate).toBeCloseTo(100);
    expect(buckets[2].deltaFromPrev).toBeNull();
  });
});
