import { sanitizeAssetUrl } from './assetUrl';
import { parseSafeNumber } from './precision';
import type {
  CreatorLevelRecord,
  CreatorPrivilegeItem,
  CreatorTierMilestone,
} from './types';

export const TIER_NAMES_BY_LOCALE: Record<string, Record<number, string>> = {
  'zh-CN': {
    1: '见习奇匠',
    2: '巧思工匠',
    3: '幻境筑师',
    4: '织梦家',
    5: '降临者',
  },
  'zh-TW': {
    1: '見習奇匠',
    2: '巧思工匠',
    3: '幻境築師',
    4: '織夢家',
    5: '降臨者',
  },
  en: {
    1: 'Apprentice Artisan',
    2: 'Ingenious Crafter',
    3: 'Realm Architect',
    4: 'Dreamweaver',
    5: 'Descender',
  },
  ja: {
    1: '見習い職人',
    2: '巧緻の工匠',
    3: '幻境の築き手',
    4: '夢紡ぎ',
    5: '降臨者',
  },
  ko: {
    1: '수습 장인',
    2: '교묘한 공예가',
    3: '환상 건축가',
    4: '꿈을 엮는 자',
    5: '강림자',
  },
  ru: {
    1: 'Ученик мастера',
    2: 'Искусный творец',
    3: 'Зодчий грёз',
    4: 'Ткач снов',
    5: 'Сошедший',
  },
  fr: {
    1: 'Apprenti artisan',
    2: 'Artisan ingénieux',
    3: 'Architecte des songes',
    4: 'Tisseur de rêves',
    5: 'Descendeur',
  },
  de: {
    1: 'Lehrling',
    2: 'Kunstfertiger Meister',
    3: 'Weltenarchitekt',
    4: 'Traumweber',
    5: 'Herabgestiegener',
  },
  es: {
    1: 'Aprendiz artesano',
    2: 'Artífice ingenioso',
    3: 'Arquitecto onírico',
    4: 'Tejedor de sueños',
    5: 'Descendedor',
  },
  pt: {
    1: 'Aprendiz artesão',
    2: 'Artífice engenhoso',
    3: 'Arquiteto onírico',
    4: 'Tecelão de sonhos',
    5: 'Descensor',
  },
};

export function getDefaultTierName(level: number, locale = 'zh-CN'): string {
  const table = TIER_NAMES_BY_LOCALE[locale] ?? TIER_NAMES_BY_LOCALE.en;
  return table[level] ?? `Lv.${level}`;
}

export function parseLevelDetailPayload(
  data: Record<string, unknown>,
  accountKey: string,
  now = Date.now()
): CreatorLevelRecord {
  const curLevel =
    parseSafeNumber(
      (data.cur_level ?? data.level ?? data.kolugc_level) as string | number
    ) ?? 0;
  const curExp =
    parseSafeNumber((data.cur_exp ?? data.exp) as string | number) ?? 0;
  const totalExp =
    parseSafeNumber(
      (data.total_exp ?? data.next_level_exp ?? data.next_exp) as string | number
    ) ?? 100;

  const rawPrivs = Array.isArray(data.privileges)
    ? data.privileges
    : Array.isArray(data.privilege_list)
    ? data.privilege_list
    : [];

  const privileges: CreatorPrivilegeItem[] = [];
  const tierPrivMap = new Map<number, string[]>();

  for (const item of rawPrivs) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    const name = String(p.name ?? p.title ?? p.privilege_name ?? '').trim();
    if (!name) continue;
    const reqLevel =
      parseSafeNumber((p.level ?? p.unlock_level) as string | number) ?? 1;
    const count = parseSafeNumber(p.count as string | number) ?? 0;
    const countText =
      count > 0
        ? `x${count}`
        : p.count_text
        ? String(p.count_text)
        : undefined;
    const unlocked =
      p.unlocked !== undefined ? Boolean(p.unlocked) : curLevel >= reqLevel;
    const iconUrl = sanitizeAssetUrl(p.icon);

    privileges.push({
      name,
      desc: p.desc ? String(p.desc) : undefined,
      countText,
      unlocked,
      unlockLevel: reqLevel,
      iconUrl,
    });

    const arr = tierPrivMap.get(reqLevel) ?? [];
    arr.push(countText ? `${name} ${countText}` : name);
    tierPrivMap.set(reqLevel, arr);
  }

  const rawRewards = Array.isArray(data.rewards) ? data.rewards : [];
  for (const item of rawRewards) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const name = String(r.name ?? r.title ?? '').trim();
    const reqLevel = parseSafeNumber(r.level as string | number) ?? 0;
    if (!name || reqLevel <= 0) continue;
    const arr = tierPrivMap.get(reqLevel) ?? [];
    if (!arr.includes(name)) {
      arr.push(name);
      tierPrivMap.set(reqLevel, arr);
    }
  }

  const tiers: CreatorTierMilestone[] = [];
  const maxTier = Math.max(5, curLevel, ...Array.from(tierPrivMap.keys()));
  for (let lv = 1; lv <= maxTier; lv += 1) {
    const items = tierPrivMap.get(lv) ?? [];
    if (items.length > 0 || lv <= 5) {
      tiers.push({
        level: lv,
        name: getDefaultTierName(lv),
        privileges: items,
      });
    }
  }

  return {
    accountKey,
    level: curLevel,
    levelName: String(data.level_name ?? getDefaultTierName(curLevel)),
    exp: curExp,
    nextExp: totalExp,
    privileges,
    tiers,
    updatedAt: now,
  };
}

export function parseHomepageLevelFallback(
  data: Record<string, unknown>,
  accountKey: string,
  existing: CreatorLevelRecord | null,
  now = Date.now()
): CreatorLevelRecord | null {
  const lv = parseSafeNumber(data.kolugc_level as string | number);
  if (lv === null || lv <= 0) return null;
  const curExp = parseSafeNumber(data.cur_exp as string | number) ?? existing?.exp ?? 0;
  const totalExp =
    parseSafeNumber(data.total_exp as string | number) ?? existing?.nextExp ?? 100;

  return {
    accountKey,
    level: lv,
    levelName: getDefaultTierName(lv),
    exp: curExp,
    nextExp: totalExp,
    privileges: existing?.privileges ?? [],
    tiers: existing?.tiers ?? [],
    updatedAt: now,
  };
}
