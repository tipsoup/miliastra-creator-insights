type PinyinFn = (
  text: string,
  options?: { toneType?: 'none' | 'symbol' | 'num'; type?: 'array' | 'string'; pattern?: 'pinyin' | 'first' }
) => string[];

let pinyinFn: PinyinFn | null = null;
let pinyinLoadPromise: Promise<boolean> | null = null;

export function isPinyinLoaded(): boolean {
  return pinyinFn !== null;
}

export async function preloadPinyin(): Promise<boolean> {
  if (pinyinFn) return true;
  if (!pinyinLoadPromise) {
    pinyinLoadPromise = import('pinyin-pro')
      .then((mod) => {
        if (typeof mod?.pinyin === 'function') {
          pinyinFn = mod.pinyin as unknown as PinyinFn;
          PINYIN_CACHE.clear();
          return true;
        }
        return false;
      })
      .catch(() => false);
  }
  return pinyinLoadPromise;
}

interface PinyinEntry {
  lowerName: string;
  fullNoSep: string;
  initials: string;
  charSyllables: Array<{ char: string; py: string }>;
}

const PINYIN_CACHE = new Map<string, PinyinEntry>();
const MAX_CACHE_SIZE = 500;

function getPinyinEntry(name: string): PinyinEntry {
  const cached = PINYIN_CACHE.get(name);
  if (cached) return cached;

  const fullArr = pinyinFn ? pinyinFn(name, { toneType: 'none', type: 'array' }) : [];
  const initArr = pinyinFn ? pinyinFn(name, { pattern: 'first', toneType: 'none', type: 'array' }) : [];
  const chars = Array.from(name);

  const charSyllables: Array<{ char: string; py: string }> = chars.map((ch, idx) => ({
    char: ch.toLowerCase(),
    py: (fullArr[idx] ?? ch).toLowerCase().replace(/[^a-z0-9]/g, ''),
  }));

  const entry: PinyinEntry = {
    lowerName: name.toLowerCase(),
    fullNoSep: fullArr
      .map((s) => s.toLowerCase().replace(/[^a-z0-9]/g, ''))
      .join(''),
    initials: initArr
      .map((s) => s.toLowerCase().replace(/[^a-z0-9]/g, ''))
      .join(''),
    charSyllables,
  };

  if (PINYIN_CACHE.size >= MAX_CACHE_SIZE) {
    PINYIN_CACHE.clear();
  }
  if (pinyinFn) {
    PINYIN_CACHE.set(name, entry);
  }
  return entry;
}

/**
 * Match mixed CJK + IME pre-edit ASCII pinyin sequences starting at any character index.
 * Example: query "千星yu" matches "千星与梦" because "千"=="千", "星"=="星", and "yu" matches "与" ("yu").
 */
function matchesMixedSequence(
  charSyllables: Array<{ char: string; py: string }>,
  compactQuery: string
): boolean {
  if (!compactQuery) return true;
  const qLen = compactQuery.length;

  for (let start = 0; start < charSyllables.length; start += 1) {
    let qi = 0;
    let ci = start;
    while (qi < qLen && ci < charSyllables.length) {
      const item = charSyllables[ci];
      if (compactQuery[qi] === item.char) {
        qi += 1;
        ci += 1;
        continue;
      }
      if (item.py) {
        const remaining = compactQuery.slice(qi);
        if (remaining.startsWith(item.py)) {
          qi += item.py.length;
          ci += 1;
          continue;
        }
        // Allow prefix match on the final syllable (e.g. "千星y" or "ha" for "好")
        if (item.py.startsWith(remaining)) {
          qi = qLen;
          ci += 1;
          break;
        }
        // Allow initial letter match if more query characters follow
        if (compactQuery[qi] === item.py[0]) {
          qi += 1;
          ci += 1;
          continue;
        }
      }
      break;
    }
    if (qi >= qLen) return true;
  }

  return false;
}

/**
 * Safe, ReDoS-free stage search supporting Chinese characters, stage IDs,
 * full pinyin ("yu" -> "与", "hao" -> "好"), pinyin initials ("qxqy"),
 * and un-committed IME pre-edit input ("hao'de", "千星yu").
 */
export function matchesStageQuery(
  stageName: string,
  stageId: string,
  rawQuery: string
): boolean {
  const safeRaw = rawQuery.trim().slice(0, 120);
  if (!safeRaw) return true;

  const lowerRaw = safeRaw.toLowerCase();
  if (stageId.toLowerCase().includes(lowerRaw)) return true;

  const entry = getPinyinEntry(stageName);
  if (entry.lowerName.includes(lowerRaw)) return true;

  // Strip spaces, IME apostrophes, and zero-width markers
  const compact = lowerRaw.replace(/[\s'\u200b-\u200d\ufeff]+/g, '');
  if (!compact) return true;

  if (entry.lowerName.includes(compact)) return true;
  if (entry.fullNoSep.includes(compact)) return true;
  if (entry.initials.includes(compact)) return true;

  return matchesMixedSequence(entry.charSyllables, compact);
}
