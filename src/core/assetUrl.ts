const OFFICIAL_ASSET_HOSTS = ['mihoyo.com', 'miyoushe.com', 'hoyoverse.com', 'hoyolab.com'];

function isOfficialAssetHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return OFFICIAL_ASSET_HOSTS.some((d) => h === d || h.endsWith(`.${d}`));
}

/**
 * Validates and normalizes remote asset URLs (covers, avatars, privilege icons).
 * - Rejects javascript:, data:, blob:, file:, and arbitrary non-HTTPS URLs.
 * - Upgrades http:// on official creator/community CDN domains to https://.
 * - Caps length at 2048 characters.
 */
export function sanitizeAssetUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:') {
      return u.toString();
    }
    if (u.protocol === 'http:' && isOfficialAssetHost(u.hostname)) {
      u.protocol = 'https:';
      return u.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}
