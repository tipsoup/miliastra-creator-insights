import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  backfillReviewAvatars,
  detectTemplateContents,
  evaluateReviewIntegrity,
  fetchStageReviewsOnDemand,
  getOfficialCommentDetailUrl,
  getOfficialStageDetailUrl,
  getOfficialUpdateLogUrl,
  getReviewsEndpoint,
  getStageNewsEndpoint,
  getSubRepliesEndpoint,
  mergeDualPassReviews,
  parseNewsListChangeLogs,
  parseReplyListRows,
} from '../src/core/reviewsClient';

describe('reviewsClient', () => {
  it('routes CN and Global review, news, and official URLs correctly', () => {
    expect(getReviewsEndpoint('cn_gf01').url).toContain('bbs-api.miyoushe.com');
    expect(getReviewsEndpoint('os_usa').url).toContain('bbs-api-os.hoyolab.com');
    expect(getStageNewsEndpoint('90000000001', 'cn_gf01', 1, 20)).toContain(
      'developer/news_list'
    );
    expect(getOfficialStageDetailUrl('90000000001', 'cn_gf01')).toContain(
      'act.miyoushe.com/ys/ugc_community/mx/'
    );
    expect(getOfficialUpdateLogUrl('90000000001', 'cn_gf01')).toContain(
      '#/update-log?level_id=90000000001'
    );
    expect(getSubRepliesEndpoint('cn_gf01').url).toContain('/level/reply/sub_replies');
    expect(getSubRepliesEndpoint('os_usa').url).toContain('bbs-api-os.hoyolab.com');
    // Keep IDs above Number.MAX_SAFE_INTEGER as strings.
    expect(getOfficialCommentDetailUrl('90000000001', 'cn_gf01', '9000000000000000001')).toContain(
      '#/sub-comment?evaluation_id=9000000000000000001'
    );
  });

  it('backfills empty sub-reply author avatars from creator profile or sibling reviews', () => {
    const rows = parseReplyListRows({
      reply_list: [
        {
          reply_id: 'r1',
          floor_id: 1,
          content: '评论内容',
          created_at: 1780000000,
          is_recommend: true,
          user_info: { uid: '10001', nickname: '玩家A', avatar: 'https://example.com/player.png' },
          reply_stat: { like_count: 0, reply_count: 1 },
          sub_replies: [
            {
              reply_id: 'sr1',
              content: '谢谢反馈',
              created_at: 1780000500,
              is_recommend: false,
              user_info: { uid: '20001', nickname: '创作者', avatar: '' },
              reply_stat: { like_count: 0 },
            },
          ],
        },
      ],
    });
    const merged = mergeDualPassReviews('cn_gf01:20001', '90000000001', [
      { sortType: 'SORT_TYPE_FLOOR_DESC', pages: 1, truncated: false, rows },
    ]);
    const backfilled = backfillReviewAvatars(
      merged,
      new Map([['20001', 'https://example.com/creator.png']])
    );
    expect(backfilled[0].subs[0].avatarUrl).toBe('https://example.com/creator.png');
  });

  it('parses developer/news_list change_logs cleanly', () => {
    const logs = parseNewsListChangeLogs({
      change_logs: [
        { version: '2.01', content: '优化关卡性能' },
        { version: '2.00', content: '' },
      ],
    });
    expect(logs.length).toBe(2);
    expect(logs[0].version).toBe('v2.01');
    expect(logs[0].content).toBe('优化关卡性能');
    expect(logs[1].version).toBe('v2.00');
  });

  it('merges dual passes by floor_id, keeps max likes, and passes 6-point integrity', () => {
    const pass1Rows = parseReplyListRows({
      reply_list: [
        {
          reply_id: 'r1',
          floor_id: 1,
          content: '很好玩，推荐~',
          created_at: 1780000000,
          is_recommend: true,
          user_info: {
            uid: '10001',
            nickname: '测试\u1CD0昵称\u0A6D',
            avatar: 'https://example.com/a.png',
          },
          reply_stat: { like_count: 3, reply_count: 2 },
          sub_replies: [
            {
              reply_id: 'sr2',
              content: '第二条子回复',
              created_at: 1780000800,
              is_recommend: true,
              user_info: { uid: '10002', nickname: '玩家乙' },
              r_user: { uid: '10000', nickname: '作者' },
              reply_stat: { like_count: 0 },
            },
            {
              reply_id: 'sr1',
              content: '第一条子回复',
              created_at: 1780000500,
              is_recommend: true,
              user_info: { uid: '10000', nickname: '作者' },
              reply_stat: { like_count: 1 },
            },
          ],
        },
        {
          reply_id: 'r2',
          floor_id: 2,
          content: '关卡设计不错',
          created_at: 1780003600,
          is_recommend: true,
          user_info: { uid: '10002', nickname: '玩家B' },
          reply_stat: { like_count: 5, reply_count: 1 },
        },
      ],
    });
    const pass2Rows = parseReplyListRows({
      reply_list: [
        {
          reply_id: 'r2',
          floor_id: 2,
          content: '关卡设计不错',
          created_at: 1780003600,
          is_recommend: true,
          user_info: { uid: '10002', nickname: '玩家B' },
          reply_stat: { like_count: 8, reply_count: 2 },
        },
        {
          reply_id: 'r3',
          floor_id: 3,
          content: '很好玩，推荐~',
          created_at: 1780007200,
          is_recommend: true,
          user_info: { uid: '10003', nickname: '玩家C' },
          reply_stat: { like_count: 1, reply_count: 0 },
        },
        {
          reply_id: 'r4',
          floor_id: 4,
          content: '很好玩，推荐~',
          created_at: 1780010800,
          is_recommend: true,
          user_info: { uid: '10004', nickname: '玩家D' },
          reply_stat: { like_count: 0, reply_count: 0 },
        },
      ],
    });

    const passes = [
      { sortType: 'SORT_TYPE_FLOOR_DESC', pages: 1, truncated: false, rows: pass1Rows },
      { sortType: 'SORT_TYPE_HOT', pages: 1, truncated: false, rows: pass2Rows },
    ];

    const merged = mergeDualPassReviews('cn_gf01:100000001', '90000000001', passes);
    expect(merged.length).toBe(4);
    const floor2 = merged.find((r) => r.floorId === 2);
    expect(floor2?.likeCount).toBe(8);
    expect(floor2?.replyCount).toBe(2);

    const integrity = evaluateReviewIntegrity(merged, 4, passes);
    expect(integrity.passed).toBe(true);

    const templates = detectTemplateContents(merged, 3);
    expect(templates).toEqual(['很好玩，推荐~']);

    const floor1 = merged.find((r) => r.floorId === 1);
    expect(floor1?.avatarUrl).toBe('https://example.com/a.png');
    expect(floor1?.subs.length).toBe(2);
    // Oldest first for sub-replies
    expect(floor1?.subs[0].replyId).toBe('sr1');
    expect(floor1?.subs[1].replyToUserName).toBe('作者');
    // Newest first for top-level reviews
    expect(merged[0].floorId).toBe(4);
    expect(floor1?.userName).toBe('测试\u1CD0昵称\u0A6D');
  });

  describe('incremental and high-volume sync', () => {
    const origFetch = globalThis.fetch;
    afterEach(() => {
      globalThis.fetch = origFetch;
      vi.restoreAllMocks();
    });

    it('skips redundant SORT_HOT pass when Pass 1 reaches totalExpected, and tracks pendingSubFloors', async () => {
      const sortTypesSeen: string[] = [];
      globalThis.fetch = vi.fn(async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? '{}'));
        sortTypesSeen.push(body.cursor?.sort_type ?? '');
        return new Response(
          JSON.stringify({
            retcode: 0,
            data: {
              total: 2,
              cursor: { next: '', has_more: false },
              reply_list: [
                {
                  reply_id: 'r2',
                  floor_id: 2,
                  content: 'Floor 2',
                  created_at: 1780000200,
                  is_recommend: true,
                  user_info: { uid: '102', nickname: 'P2' },
                  reply_stat: { like_count: 1, reply_count: 2 },
                  sub_replies: [],
                },
                {
                  reply_id: 'r1',
                  floor_id: 1,
                  content: 'Floor 1',
                  created_at: 1780000100,
                  is_recommend: true,
                  user_info: { uid: '101', nickname: 'P1' },
                  reply_stat: { like_count: 0, reply_count: 1 },
                  sub_replies: [],
                },
              ],
            },
          }),
          { status: 200 }
        );
      }) as typeof fetch;

      // subReplyBudget: 0 so both unhydrated floors stay pendingSubFloors = 2 without extra network calls
      const res = await fetchStageReviewsOnDemand('cn_gf01:1', '90000000001', 'cn_gf01', 1, undefined, {
        subReplyBudget: 0,
      });
      expect(sortTypesSeen).toEqual(['SORT_TYPE_FLOOR_DESC']);
      expect(res.reviews).toHaveLength(2);
      expect(res.meta.passed).toBe(true);
      expect(res.meta.pendingSubFloors).toBe(2);
    });

    it('stops early on known unchanged pages in incremental mode and preserves hydrated subs', async () => {
      let pageCalls = 0;
      globalThis.fetch = vi.fn(async (_url, init) => {
        pageCalls += 1;
        const body = JSON.parse(String(init?.body ?? '{}'));
        const cur = body.cursor?.next ?? '';
        if (!cur) {
          return new Response(
            JSON.stringify({
              retcode: 0,
              data: {
                total: 3,
                cursor: { next: 'p2', has_more: true },
                reply_list: [
                  {
                    reply_id: 'r3',
                    floor_id: 3,
                    content: 'New review',
                    created_at: 1780000300,
                    is_recommend: true,
                    user_info: { uid: '103', nickname: 'P3' },
                    reply_stat: { like_count: 0, reply_count: 0 },
                  },
                ],
              },
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            retcode: 0,
            data: {
              total: 3,
              cursor: { next: cur === 'p2' ? 'p3' : 'p4', has_more: true },
              reply_list: [
                {
                  reply_id: cur === 'p2' ? 'r2' : 'r1',
                  floor_id: cur === 'p2' ? 2 : 1,
                  content: 'Existing review',
                  created_at: cur === 'p2' ? 1780000200 : 1780000100,
                  is_recommend: true,
                  user_info: { uid: '102', nickname: 'P2' },
                  reply_stat: { like_count: 1, reply_count: cur === 'p2' ? 1 : 0 },
                  sub_replies: [],
                },
              ],
            },
          }),
          { status: 200 }
        );
      }) as typeof fetch;

      const res = await fetchStageReviewsOnDemand('cn_gf01:1', '90000000001', 'cn_gf01', 1, undefined, {
        existingReviews: [
          {
            id: 'cn_gf01:1:90000000001:f:2',
            accountKey: 'cn_gf01:1',
            stageId: '90000000001',
            replyId: 'r2',
            floorId: 2,
            uid: '102',
            userName: 'P2',
            content: 'Existing review',
            createdTs: 1780000200,
            createdDate: '2026-05-29',
            createdTimeStr: '2026-05-29 12:00:00',
            ipRegion: '',
            isRecommend: true,
            likeCount: 1,
            replyCount: 1,
            isOwner: false,
            subs: [
              {
                replyId: 'sr2',
                uid: '1',
                userName: 'Creator',
                content: 'Hydrated reply',
                createdTs: 1780000250,
                createdDate: '2026-05-29',
                isRecommend: true,
                likeCount: 0,
              },
            ],
          },
          {
            id: 'cn_gf01:1:90000000001:f:1',
            accountKey: 'cn_gf01:1',
            stageId: '90000000001',
            replyId: 'r1',
            floorId: 1,
            uid: '101',
            userName: 'P1',
            content: 'Existing review',
            createdTs: 1780000100,
            createdDate: '2026-05-29',
            createdTimeStr: '2026-05-29 11:58:20',
            ipRegion: '',
            isRecommend: true,
            likeCount: 0,
            replyCount: 0,
            isOwner: false,
            subs: [],
          },
        ],
        previousMeta: {
          id: 'cn_gf01:1:90000000001',
          accountKey: 'cn_gf01:1',
          stageId: '90000000001',
          totalExpected: 2,
          fetchedCount: 2,
          goodCount: 2,
          badCount: 0,
          passed: true,
          checks: {
            countMatchesTotal: true,
            replyIdUnique: true,
            floorIdentity: true,
            noDegradedPass: true,
            allPassesProduced: true,
            floorIdPresent: true,
          },
          lastSyncAt: 1000,
        },
        subReplyBudget: 10,
      });

      expect(pageCalls).toBe(3); // p1 (new r3) + p2 (known r2) + p3 (known r1) -> stops cleanly
      expect(res.meta.syncMode).toBe('incremental');
      expect(res.reviews).toHaveLength(3);
      const r2 = res.reviews.find((r) => r.replyId === 'r2');
      expect(r2?.subs).toHaveLength(1);
      expect(r2?.subs[0].replyId).toBe('sr2');
    });

    it('short-circuits on Page 1 with noChange=true when total and top page are unchanged', async () => {
      let pageCalls = 0;
      globalThis.fetch = vi.fn(async () => {
        pageCalls += 1;
        return new Response(
          JSON.stringify({
            retcode: 0,
            data: {
              total: 1,
              cursor: { next: 'p2', has_more: true },
              reply_list: [
                {
                  reply_id: 'r1',
                  floor_id: 1,
                  content: 'Unchanged review',
                  created_at: 1780000100,
                  is_recommend: true,
                  user_info: { uid: '101', nickname: 'P1' },
                  reply_stat: { like_count: 0, reply_count: 0 },
                },
              ],
            },
          }),
          { status: 200 }
        );
      }) as typeof fetch;

      const res = await fetchStageReviewsOnDemand('cn_gf01:1', '90000000001', 'cn_gf01', 1, undefined, {
        existingReviews: [
          {
            id: 'cn_gf01:1:90000000001:f:1',
            accountKey: 'cn_gf01:1',
            stageId: '90000000001',
            replyId: 'r1',
            floorId: 1,
            uid: '101',
            userName: 'P1',
            content: 'Unchanged review',
            createdTs: 1780000100,
            createdDate: '2026-05-29',
            createdTimeStr: '2026-05-29 11:58:20',
            ipRegion: '',
            isRecommend: true,
            likeCount: 0,
            replyCount: 0,
            isOwner: false,
            subs: [],
          },
        ],
        previousMeta: {
          id: 'cn_gf01:1:90000000001',
          accountKey: 'cn_gf01:1',
          stageId: '90000000001',
          totalExpected: 1,
          fetchedCount: 1,
          goodCount: 1,
          badCount: 0,
          passed: true,
          checks: {
            countMatchesTotal: true,
            replyIdUnique: true,
            floorIdentity: true,
            noDegradedPass: true,
            allPassesProduced: true,
            floorIdPresent: true,
          },
          lastSyncAt: 1000,
        },
        subReplyBudget: 10,
      });

      expect(pageCalls).toBe(1);
      expect(res.meta.noChange).toBe(true);
    });
  });
});
