import { beforeAll, describe, expect, it } from 'vitest';
import { isPinyinLoaded, matchesStageQuery, preloadPinyin } from '../src/core/pinyinSearch';

describe('matchesStageQuery', () => {
  const sampleName = '千星与奇域之旅';
  const sampleId = '10002000300';

  it('matches Chinese exact substrings and Stage IDs before pinyin preload', () => {
    expect(matchesStageQuery(sampleName, sampleId, '千星')).toBe(true);
    expect(matchesStageQuery(sampleName, sampleId, '20003')).toBe(true);
    expect(matchesStageQuery(sampleName, sampleId, '')).toBe(true);
  });

  describe('with preloaded pinyin dictionary', () => {
    beforeAll(async () => {
      const ok = await preloadPinyin();
      expect(ok).toBe(true);
      expect(isPinyinLoaded()).toBe(true);
    });

    it('matches uncommitted Pinyin syllables and initials', () => {
      expect(matchesStageQuery(sampleName, sampleId, 'yu')).toBe(true);
      expect(matchesStageQuery(sampleName, sampleId, 'qiyu')).toBe(true);
      expect(matchesStageQuery(sampleName, sampleId, 'qxyqyzl')).toBe(true);
      expect(matchesStageQuery('你好世界', '1', 'hao')).toBe(true);
      expect(matchesStageQuery('你好世界', '1', "hao'shi")).toBe(true);
    });

    it('matches mixed CJK + IME pre-edit pinyin sequences', () => {
      expect(matchesStageQuery(sampleName, sampleId, '千星yu')).toBe(true);
      expect(matchesStageQuery(sampleName, sampleId, '千星yq')).toBe(true);
    });

    it('handles special regex characters safely without throwing', () => {
      expect(matchesStageQuery(sampleName, sampleId, '[(*+?\\')).toBe(false);
      expect(matchesStageQuery('Test (Alpha)', '99', '(alpha')).toBe(true);
    });
  });
});
