import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Download, FileSpreadsheet, Upload } from 'lucide-react';
import {
  computeBackupReminderState,
  getLastBackupExportAt,
  recordBackupExportNow,
} from '../../core/backupReminder';
import type {
  DashboardSnapshot,
  FullBackupExportOptions,
  HealthSeverity,
  ImportMode,
  ImportPreviewDiff,
} from '../../core/types';
import { sendRuntimeMessage } from '../../extension/protocol';
import { t, type ResolvedLocale } from '../../i18n';
import { buildStageMetricsCsv, buildUserMetricsCsv } from '../../storage/backup';
import { CustomSelect } from '../../ui/components/CustomSelect';
import {
  AllDataExportModal,
  CreatorCsvExportModal,
} from '../../ui/components/ExportModals';
import { StageExportModal } from '../../ui/components/StageExportModal';

interface ArchivePageProps {
  snapshot: DashboardSnapshot;
  locale: ResolvedLocale;
  onRefresh: () => Promise<void>;
}

export const ArchivePage: React.FC<ArchivePageProps> = ({
  snapshot,
  locale,
  onRefresh,
}) => {
  const sevLabels: Record<HealthSeverity, string> = {
    info: t(locale, 'sevInfo'),
    warning: t(locale, 'sevWarning'),
    error: t(locale, 'sevError'),
    upgrade_required: t(locale, 'sevUpgrade'),
  };
  const [exportFailed, setExportFailed] = useState(false);
  const [importText, setImportText] = useState<string>('');
  const [preview, setPreview] = useState<ImportPreviewDiff | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [sevFilter, setSevFilter] = useState<'all' | HealthSeverity>('all');
  const [showAllExportModal, setShowAllExportModal] = useState(false);
  const [showCreatorExportModal, setShowCreatorExportModal] = useState(false);
  const [showStageExportModal, setShowStageExportModal] = useState(false);
  const [lastBackupExportAt, setLastBackupExportAt] = useState<number | null>(null);

  useEffect(() => {
    void getLastBackupExportAt().then(setLastBackupExportAt);
  }, []);

  const backupReminder = useMemo(
    () => computeBackupReminderState(snapshot.dailyUser.length, lastBackupExportAt),
    [snapshot.dailyUser.length, lastBackupExportAt]
  );

  const handleExportJson = async (options: FullBackupExportOptions) => {
    setShowAllExportModal(false);
    const res = await sendRuntimeMessage({ type: 'EXPORT_BACKUP', options });
    setExportFailed(!res.ok || !res.data);
    if (!res.ok || !res.data) return;
    const blob = new Blob([JSON.stringify(res.data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `miliastra-insights-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    await recordBackupExportNow();
    setLastBackupExportAt(Date.now());
  };

  const handleExportUserCsv = async (accountKey: string, range: 'all' | '30' | '90') => {
    setShowCreatorExportModal(false);
    const resp = await sendRuntimeMessage<DashboardSnapshot>({
      type: 'GET_STATE',
      accountKey,
    });
    if (!resp.ok || !resp.data || resp.data.activeAccount?.accountKey !== accountKey) {
      setExportFailed(true);
      return;
    }
    setExportFailed(false);
    const targetSnap = resp.data;
    const dailyRows =
      range === '30'
        ? targetSnap.dailyUser.slice(-30)
        : range === '90'
        ? targetSnap.dailyUser.slice(-90)
        : targetSnap.dailyUser;
    const subMap = new Map<string, { abs: number | null; delta: number | null }>();
    for (const pt of targetSnap.stitchedSubscribers?.points ?? []) {
      subMap.set(pt.date, { abs: pt.absoluteCount, delta: pt.dailyDelta });
    }
    const csv = buildUserMetricsCsv(dailyRows, subMap, locale);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `miliastra-creator-daily-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSelectedStages = (selectedIds: string[]) => {
    setShowStageExportModal(false);
    setExportFailed(false);
    const csv = buildStageMetricsCsv(snapshot.stages, snapshot.dailyStage, selectedIds, locale);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `miliastra-stage-daily-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    setImportMessage(null);
    const text = await file.text();
    setImportText(text);
    const res = await sendRuntimeMessage<ImportPreviewDiff>({
      type: 'PREVIEW_IMPORT',
      rawText: text,
    });
    if (res.ok && res.data) {
      setPreview(res.data);
    } else {
      setPreview(null);
      setImportMessage(t(locale, 'backupInvalid'));
    }
  };

  const handleApplyImport = async () => {
    if (!importText || !preview?.valid) return;
    const res = await sendRuntimeMessage({
      type: 'APPLY_IMPORT',
      rawText: importText,
      mode: importMode,
    });
    if (res.ok) {
      setImportMessage(t(locale, 'importSuccessMsg'));
      setImportText('');
      setPreview(null);
      await onRefresh();
    } else {
      setImportMessage(t(locale, res.rollbackFailed ? 'rollbackFailed' : 'importFailed'));
    }
  };

  const filteredLogs = useMemo(() => {
    if (sevFilter === 'all') return snapshot.healthLogs;
    return snapshot.healthLogs.filter((l) => l.severity === sevFilter);
  }, [snapshot.healthLogs, sevFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Storage Summary */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: 12,
        }}
      >
        <div className="mci-panel" style={{ padding: 14 }}>
          <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>{t(locale, 'archiveAccountsCard')}</div>
          <div className="tnum" style={{ fontSize: '1.6923rem', fontWeight: 700, marginTop: 4 }}>
            {snapshot.accounts.length}
          </div>
        </div>
        <div className="mci-panel" style={{ padding: 14 }}>
          <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>{t(locale, 'archiveDailyCard')}</div>
          <div className="tnum" style={{ fontSize: '1.6923rem', fontWeight: 700, marginTop: 4 }}>
            {snapshot.dailyUser.length}
          </div>
        </div>
        <div className="mci-panel" style={{ padding: 14 }}>
          <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>{t(locale, 'archiveStagesCard')}</div>
          <div className="tnum" style={{ fontSize: '1.6923rem', fontWeight: 700, marginTop: 4 }}>
            {snapshot.stages.length}
          </div>
        </div>
        <div className="mci-panel" style={{ padding: 14 }}>
          <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>{t(locale, 'archiveWindowsCard')}</div>
          <div className="tnum" style={{ fontSize: '1.6923rem', fontWeight: 700, marginTop: 4 }}>
            {snapshot.subscriberWindows.length}
          </div>
        </div>
      </div>

      {/* Export + Import Grid */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
          gap: 16,
        }}
      >
        <section className="mci-panel" style={{ padding: 18 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: '1.1538rem', fontWeight: 700 }}>
            {t(locale, 'exportCenterTitle')}
          </h3>
          <p style={{ margin: '0 0 14px', fontSize: '0.9615rem', color: 'var(--text-secondary)' }}>
            {t(locale, 'exportCenterDesc')}
          </p>
          {backupReminder.shouldRemind && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 10px',
                marginBottom: 12,
                borderRadius: 6,
                border: '1px solid var(--border-subtle)',
                background: 'var(--bg-subtle)',
                color: 'var(--text-secondary)',
                fontSize: '0.8846rem',
              }}
            >
              <AlertCircle size={14} color="var(--warning)" style={{ flexShrink: 0 }} />
              <span>
                {backupReminder.reason === 'stale'
                  ? t(locale, 'backupReminderStale', { days: backupReminder.daysSinceExport ?? 30 })
                  : t(locale, 'backupReminderNever')}
              </span>
            </div>
          )}
          {exportFailed && <p role="alert" style={{ color: 'var(--danger)' }}>{t(locale, 'exportFailed')}</p>}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                (snapshot.settings.focusMode ?? 'unique_only') === 'unique_only'
                  ? 'repeat(2, minmax(0, 1fr))'
                  : 'repeat(3, minmax(0, 1fr))',
              gap: 8,
            }}
          >
            <button type="button" className="mci-btn mci-btn-primary" onClick={() => setShowAllExportModal(true)}>
              <Download size={14} /> {t(locale, 'exportAllJson')}
            </button>
            <button
              type="button"
              className="mci-btn"
              disabled={snapshot.accounts.length === 0}
              onClick={() => setShowCreatorExportModal(true)}
            >
              <FileSpreadsheet size={14} /> {t(locale, 'exportUserCsv')}
            </button>
            {(snapshot.settings.focusMode ?? 'unique_only') !== 'unique_only' && (
              <button
                type="button"
                className="mci-btn"
                disabled={snapshot.stages.length === 0}
                onClick={() => setShowStageExportModal(true)}
              >
                <FileSpreadsheet size={14} /> {t(locale, 'exportStageCsv')}
              </button>
            )}
          </div>
        </section>

        <section className="mci-panel" style={{ padding: 18 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: '1.1538rem', fontWeight: 700 }}>
            {t(locale, 'importSectionTitle')}
          </h3>
          <label
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: 16,
              borderRadius: 8,
              border: '1.5px dashed var(--border-strong)',
              background: 'var(--bg-subtle)',
              cursor: 'pointer',
              fontSize: '0.9615rem',
            }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleFilePick(e.dataTransfer.files?.[0]);
            }}
          >
            <Upload size={18} color="var(--accent)" />
            <span>{t(locale, 'importDropHint')}</span>
            <input
              type="file"
              accept=".json,application/json"
              style={{ display: 'none' }}
              onChange={(e) => void handleFilePick(e.target.files?.[0])}
            />
          </label>

          {preview && (
            <div style={{ marginTop: 12, fontSize: '0.9615rem' }}>
              {!preview.valid ? (
                <div style={{ color: 'var(--danger)', fontWeight: 600 }}>
                  {t(locale, 'importVerifyFailed')}
                  {locale === 'zh-CN' && preview.error ? preview.error : t(locale, 'backupInvalid')}
                </div>
              ) : (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ color: 'var(--success)', fontWeight: 600 }}>
                    {t(locale, 'importNewSummaryTitle')} ({preview.exportedAt?.slice(0, 19).replace('T', ' ')})
                  </div>
                  <div className="tnum" style={{ fontSize: '0.9231rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                    <div>
                      • {t(locale, 'archiveAccountsCard')}: <b>+{preview.counts.accounts.newItems}</b> ({preview.counts.accounts.updatedItems})
                      {preview.details?.newAccounts.length ? ` — ${preview.details.newAccounts.join(', ')}` : ''}
                    </div>
                    <div>
                      • {t(locale, 'archiveDailyCard')}: <b>+{preview.counts.dailyUser.newItems}</b>
                      {preview.details?.newCreatorDateRange ? ` (${preview.details.newCreatorDateRange})` : ''}
                    </div>
                    <div>
                      • {t(locale, 'archiveStagesCard')}: <b>+{preview.counts.stages.newItems}</b>
                      {preview.details?.newStages.length
                        ? ` — ${preview.details.newStages.map((s) => s.stageName).join(', ')}`
                        : ''}
                    </div>
                    <div>
                      • {t(locale, 'archiveReviewsTitle')}: <b>+{preview.counts.stageReviews.newItems}</b> ·{' '}
                      {t(locale, 'archiveWindowsCard')}: <b>+{preview.counts.anchors.newItems}</b>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                    <CustomSelect
                      value={importMode}
                      options={[
                        { value: 'merge', label: t(locale, 'importModeMerge') },
                        { value: 'replace', label: t(locale, 'importModeReplace') },
                      ]}
                      onChange={(v) => setImportMode(v as ImportMode)}
                    />
                    <button
                      type="button"
                      className="mci-btn mci-btn-primary"
                      onClick={() => void handleApplyImport()}
                    >
                      {t(locale, 'confirmImport')}
                    </button>
                    <button
                      type="button"
                      className="mci-btn"
                      onClick={() => {
                        setPreview(null);
                        setImportText('');
                      }}
                    >
                      {t(locale, 'cancel')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {importMessage && (
            <div style={{ marginTop: 8, fontSize: '0.9231rem', color: 'var(--accent)', fontWeight: 600 }}>
              {importMessage}
            </div>
          )}
        </section>
      </div>

      {/* Integrity & Anomaly Log */}
      <section className="mci-panel" style={{ padding: 18 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 12,
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1.1538rem', fontWeight: 700 }}>
            {t(locale, 'archiveHealthTitle')} ({filteredLogs.length})
          </h3>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(['all', 'upgrade_required', 'error', 'warning', 'info'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={`mci-btn ${sevFilter === s ? 'mci-btn-primary' : ''}`}
                style={{ padding: '4px 9px', fontSize: '0.8846rem' }}
                onClick={() => setSevFilter(s)}
              >
                {s === 'all' ? t(locale, 'sevAll') : sevLabels[s]}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', fontSize: '0.9615rem' }}>
            {t(locale, 'archiveHealthEmpty')}
          </div>
        ) : (
          <div style={{ overflowX: 'auto', maxHeight: 360 }}>
            <table className="mci-table">
              <thead>
                <tr>
                  <th>{t(locale, 'archiveColTime')}</th>
                  <th>{t(locale, 'archiveColSeverity')}</th>
                  <th>{t(locale, 'archiveColTitle')}</th>
                  <th>{t(locale, 'archiveColDetail')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="tnum" style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td>
                      <span className={`mci-pill-badge mci-pill-${log.severity}`}>
                        {sevLabels[log.severity]}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }} className="mci-selectable">{log.title}</td>
                    <td style={{ color: 'var(--text-secondary)' }} className="mci-selectable">{log.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <AllDataExportModal
        open={showAllExportModal}
        locale={locale}
        onConfirm={(opts) => void handleExportJson(opts)}
        onClose={() => setShowAllExportModal(false)}
      />

      <CreatorCsvExportModal
        open={showCreatorExportModal}
        accounts={snapshot.accounts}
        activeAccountKey={snapshot.activeAccount?.accountKey ?? null}
        locale={locale}
        onConfirm={(k, r) => void handleExportUserCsv(k, r)}
        onClose={() => setShowCreatorExportModal(false)}
      />

      <StageExportModal
        open={showStageExportModal}
        stages={snapshot.stages}
        locale={locale}
        onConfirm={handleExportSelectedStages}
        onClose={() => setShowStageExportModal(false)}
      />
    </div>
  );
};
