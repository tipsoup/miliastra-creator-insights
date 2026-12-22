import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PROJECT_META } from '../src/core/projectMeta';
import { checkForUpdates, newerVersion, UPDATE_KEYS, zipName } from '../src/core/updates';
import { ALL_LOCALE_CODES, t } from '../src/i18n';

describe('GitHub release checks', () => {
  let saved: Record<string, unknown>;
  const request = vi.fn<typeof fetch>();
  const release = {
    tag_name: 'v2.10.0', draft: false, prerelease: false,
    assets: [{ name: 'miliastra-creator-insights-v2.10.0.zip', state: 'uploaded',
      browser_download_url: 'https://example.com/untrusted' }],
    body: 'not for storage',
  };

  beforeEach(() => {
    saved = {};
    vi.stubGlobal('chrome', { storage: { local: {
      get: async () => ({ ...saved }),
      set: async (patch: object) => { Object.assign(saved, patch); },
    } } });
    request.mockReset().mockImplementation(async () => Response.json(release));
    vi.stubGlobal('fetch', request);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('compares numeric versions and rejects prerelease or unsafe tag names', () => {
    expect(newerVersion('v2.10.0', '2.9.9')).toBe('2.10.0');
    expect(newerVersion('3.0.0', '2.10.0')).toBe('3.0.0');
    for (const tag of ['v2.2.0', '2.3.0', 'v3.0.0-beta', 'v3.0.0/other', '3.00.0', 'invalid']) {
      expect(newerVersion(tag, '2.3.0')).toBeNull();
    }
    expect(zipName('2.10.0')).toBe(release.assets[0].name);
  });

  it('coalesces concurrent requests, stores only metadata and enforces a rolling day', async () => {
    const start = Date.now();
    const now = vi.spyOn(Date, 'now').mockReturnValue(start);
    await Promise.all([checkForUpdates(false), checkForUpdates(false), checkForUpdates(true)]);
    expect(request).toHaveBeenCalledTimes(1);
    const [url, options] = request.mock.calls[0];
    expect(url).toBe('https://api.github.com/repos/tipsoup/miliastra-creator-insights/releases/latest');
    expect(options).toMatchObject({ method: 'GET', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
    expect(options?.body).toBeUndefined();
    expect(options?.headers).toBeUndefined();
    expect(saved[UPDATE_KEYS.result]).toEqual({
      status: 'ok', checkedAt: start, tag: release.tag_name, hasZip: true,
    });
    now.mockReturnValue(start + 86_399_999);
    await checkForUpdates(false);
    expect(request).toHaveBeenCalledTimes(1);
    now.mockReturnValue(start + 86_400_000);
    await checkForUpdates(false);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('allows manual checks while disabled and keeps the preference on this device', async () => {
    saved[UPDATE_KEYS.enabled] = false;
    await checkForUpdates(false);
    expect(request).not.toHaveBeenCalled();
    await checkForUpdates(true);
    await checkForUpdates(true);
    expect(request).toHaveBeenCalledTimes(2);
    expect(saved[UPDATE_KEYS.enabled]).toBe(false);
    saved[UPDATE_KEYS.enabled] = true;
    await checkForUpdates(false);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('limits failed attempts and never reports an unavailable version as current', async () => {
    request.mockRejectedValueOnce(new Error('offline'));
    await checkForUpdates(false);
    await checkForUpdates(false);
    expect(request).toHaveBeenCalledTimes(1);
    expect(saved[UPDATE_KEYS.result]).toMatchObject({ status: 'failed' });
    request.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await checkForUpdates(true);
    expect(saved[UPDATE_KEYS.result]).toMatchObject({ status: 'unavailable' });
  });

  it('does not offer unrelated downloads or unstable versions', async () => {
    request.mockResolvedValueOnce(Response.json({ ...release, tag_name: 'v3.0.0' }));
    await checkForUpdates(true);
    expect(saved[UPDATE_KEYS.result]).toMatchObject({ status: 'ok', hasZip: false });
    for (const patch of [{ draft: true }, { prerelease: true }, { tag_name: 'v4.0.0#' }]) {
      request.mockResolvedValueOnce(Response.json({ ...release, ...patch }));
      await checkForUpdates(true);
      expect(saved[UPDATE_KEYS.result]).toMatchObject({ status: 'failed' });
    }
  });

  it('includes the version, check time and privacy disclosure in all locales', () => {
    for (const locale of ALL_LOCALE_CODES) {
      expect(t(locale, 'updateAvailable', { version: PROJECT_META.version })).toContain(PROJECT_META.version);
      expect(t(locale, 'updateLast', { time: '12:34' })).toContain('12:34');
      expect(t(locale, 'updatePrivacy')).toMatch(/GitHub.*IP/);
      expect(t(locale, 'updatePrivacy')).toContain('24');
      expect(t(locale, 'updateUnavailable')).not.toMatch(/GitHub|404/i);
      expect(t(locale, 'updateUnavailable')).not.toBe(t(locale, 'updateCurrent'));
    }
  });
});
