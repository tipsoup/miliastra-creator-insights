import { describe, expect, it } from 'vitest';
import { parseLevelDetailPayload } from '../src/core/levelParser';

describe('levelParser', () => {
  it('preserves privilege unlockLevel and sanitized iconUrl from get_level_detail', () => {
    const parsed = parseLevelDetailPayload(
      {
        cur_level: 3,
        cur_exp: 40,
        total_exp: 100,
        privileges: [
          {
            name: '云存档',
            level: 1,
            count: 20,
            icon: 'https://example.com/icons/cloud.svg',
          },
          {
            name: '排行榜功能',
            level: 5,
            count: 0,
            icon: 'javascript:alert(1)',
          },
        ],
      },
      'cn_gf01:10001'
    );

    expect(parsed.level).toBe(3);
    expect(parsed.privileges).toHaveLength(2);
    expect(parsed.privileges[0].unlockLevel).toBe(1);
    expect(parsed.privileges[0].unlocked).toBe(true);
    expect(parsed.privileges[0].iconUrl).toBe('https://example.com/icons/cloud.svg');
    expect(parsed.privileges[1].unlockLevel).toBe(5);
    expect(parsed.privileges[1].unlocked).toBe(false);
    expect(parsed.privileges[1].iconUrl).toBeUndefined();
  });
});
