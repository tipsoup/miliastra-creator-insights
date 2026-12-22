import { Download, ExternalLink, RefreshCw } from 'lucide-react';
import { PROJECT_META } from '../../core/projectMeta';
import { zipName } from '../../core/updates';
import { t, type ResolvedLocale } from '../../i18n';
import type { Updates } from '../useUpdates';

export function UpdatePanel({ updates, locale }: { updates: Updates; locale: ResolvedLocale }) {
  const { result, version, enabled, busy, failed } = updates;
  const base = PROJECT_META.releasesUrl;
  const releaseUrl = version ? `${base}/tag/${result?.tag}` : base;
  const status = busy ? t(locale, 'updateChecking')
    : failed || result?.status === 'failed' ? t(locale, 'updateFailed')
    : result?.status === 'unavailable' ? t(locale, 'updateUnavailable')
    : version ? t(locale, 'updateAvailable', { version })
    : result?.status === 'ok' ? t(locale, 'updateCurrent') : '';

  return (
    <section className="mci-panel mci-updates">
      <div className="mci-update-row">
        <h3>{t(locale, 'updateHeading')} <span className="mci-pill-badge mci-pill-info">v{PROJECT_META.version}</span></h3>
        <label>
          <input type="checkbox" checked={enabled} onChange={(e) => void updates.toggle(e.target.checked)} />
          {t(locale, 'updateAuto')}
        </label>
      </div>
      <p>{t(locale, 'updatePrivacy')}</p>
      <div className="mci-update-row">
        <div role="status">
          <strong style={{ color: version && !busy ? 'var(--success)' : undefined }}>{status}</strong>
          {result && !busy && (
            <p>{t(locale, 'updateLast', { time: new Date(result.checkedAt).toLocaleString(locale) })}</p>
          )}
        </div>
        <div className="mci-update-actions">
          <button className="mci-btn" type="button" disabled={busy} onClick={() => void updates.checkNow()}>
            <RefreshCw size={13} className={busy ? 'mci-spin' : ''} />
            {t(locale, 'updateManual')}
          </button>
          <a className="mci-btn" href={releaseUrl} target="_blank" rel="noopener noreferrer">
            {t(locale, 'updateNotes')} <ExternalLink size={12} />
          </a>
          {version && result?.hasZip && (
            <a className="mci-btn mci-btn-primary" target="_blank" rel="noopener noreferrer"
              href={`${base}/download/${result.tag}/${zipName(version)}`}>
              <Download size={13} /> {t(locale, 'updateDownload')}
            </a>
          )}
          {version && (
            <button className="mci-btn" type="button" onClick={() => void updates.toggleIgnore()}>
              {t(locale, updates.notify ? 'updateIgnore' : 'updateRestore')}
            </button>
          )}
        </div>
      </div>
      {version && <p>{t(locale, 'updateInstall')}</p>}
    </section>
  );
}
