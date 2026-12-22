import { PROJECT_META } from './projectMeta';

// Device-specific preferences. Never include these in portable creator backups.
export const UPDATE_KEYS = {
  enabled: 'mci_auto_update_checks',
  ignored: 'mci_ignored_version',
  attempt: 'mci_release_attempt',
  result: 'mci_release_check',
} as const;

export interface ReleaseCheck {
  checkedAt: number;
  status: 'ok' | 'unavailable' | 'failed';
  tag?: string;
  hasZip?: boolean;
}

const DAY = 24 * 60 * 60 * 1000;
const TAG = /^v?(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/;

export function newerVersion(tag?: string, installed: string = PROJECT_META.version): string | null {
  if (!tag || !TAG.test(tag) || !TAG.test(installed)) return null;
  const version = tag.replace(/^v/, '');
  const current = installed.replace(/^v/, '').split('.').map(Number);
  const parts = version.split('.').map(Number);
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] !== current[i]) return parts[i] > current[i] ? version : null;
  }
  return null;
}

export function zipName(version: string): string {
  return `miliastra-creator-insights-v${version}.zip`;
}

async function check(manual: boolean): Promise<void> {
  const { enabled, attempt, result } = UPDATE_KEYS;
  const saved = await chrome.storage.local.get([enabled, attempt]);
  const checkedAt = Date.now();
  const previous = saved[attempt];
  if (!manual && (saved[enabled] === false ||
      (typeof previous === 'number' && checkedAt - previous < DAY))) return;

  // Reserve the interval before network I/O, even if the worker is interrupted.
  await chrome.storage.local.set({ [attempt]: checkedAt });
  const next: ReleaseCheck = { checkedAt, status: 'failed' };
  try {
    const response = await fetch(PROJECT_META.latestReleaseApi, {
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 404) {
      next.status = 'unavailable';
    } else if (response.ok) {
      const release = await response.json();
      const tag = release?.tag_name;
      if (typeof tag === 'string' && TAG.test(tag) && !release.draft && !release.prerelease) {
        next.status = 'ok';
        next.tag = tag;
        // Never accept a remote URL, body, HTML or code as UI content.
        const name = zipName(tag.replace(/^v/, ''));
        next.hasZip = Array.isArray(release.assets) && release.assets.some(
          (asset: { name?: string; state?: string }) => asset?.name === name && asset.state === 'uploaded'
        );
      }
    }
  } catch {
    // Keep failures local and store neither response bodies nor exception details.
  }
  await chrome.storage.local.set({ [result]: next });
}

let pending: Promise<void> | undefined;
export function checkForUpdates(manual: boolean): Promise<void> {
  if (!pending) pending = check(manual).finally(() => { pending = undefined; });
  return pending;
}
