import React, { useEffect, useState } from 'react';
import { Check, Download, FileSpreadsheet, User } from 'lucide-react';
import type { AccountProfile, FullBackupExportOptions } from '../../core/types';
import { getRegionLabel, t, type ResolvedLocale } from '../../i18n';
import { DEFAULT_FULL_BACKUP_OPTIONS } from '../../storage/backup';
import { AnimatedModal } from './AnimatedModal';
import { CustomSelect } from './CustomSelect';

interface AllDataExportModalProps {
  open: boolean;
  locale: ResolvedLocale;
  onConfirm: (options: FullBackupExportOptions) => void;
  onClose: () => void;
}

const OPTION_KEYS: Array<{ key: keyof FullBackupExportOptions; labelKey: Parameters<typeof t>[1] }> = [
  { key: 'includeAccountsAndDaily', labelKey: 'exportOptAccountsDaily' },
  { key: 'includeSubscribers', labelKey: 'exportOptSubscribers' },
  { key: 'includeStages', labelKey: 'exportOptStages' },
  { key: 'includeReviews', labelKey: 'exportOptReviews' },
  { key: 'includeCreatorLevels', labelKey: 'exportOptCreatorLevels' },
  { key: 'includeUpdateLogs', labelKey: 'exportOptUpdateLogs' },
  { key: 'includeSettings', labelKey: 'exportOptSettings' },
  { key: 'includeHealthLogs', labelKey: 'exportOptHealthLogs' },
];

export const AllDataExportModal: React.FC<AllDataExportModalProps> = ({
  open,
  locale,
  onConfirm,
  onClose,
}) => {
  const [opts, setOpts] = useState<FullBackupExportOptions>(DEFAULT_FULL_BACKUP_OPTIONS);

  useEffect(() => {
    if (open) setOpts(DEFAULT_FULL_BACKUP_OPTIONS);
  }, [open]);

  const anySelected = Object.values(opts).some(Boolean);

  return (
    <AnimatedModal
      open={open}
      title={
        <>
          <Download size={15} color="var(--accent)" />
          <span>{t(locale, 'exportAllModalTitle')}</span>
        </>
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className="mci-btn" onClick={onClose}>
            {t(locale, 'cancel')}
          </button>
          <button
            type="button"
            className="mci-btn mci-btn-primary"
            disabled={!anySelected}
            onClick={() => onConfirm(opts)}
          >
            <Download size={13} /> {t(locale, 'exportAllJson')}
          </button>
        </>
      }
    >
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: '0.9231rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          {t(locale, 'exportAllModalDesc')}
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 8,
          }}
        >
          {OPTION_KEYS.map(({ key, labelKey }) => (
            <label
              key={key}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '8px 10px',
                borderRadius: 6,
                border: '1px solid var(--border-subtle)',
                background: opts[key] ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                cursor: 'pointer',
                fontSize: '0.9615rem',
                fontWeight: opts[key] ? 600 : 500,
                transition: 'background 0.14s ease, border-color 0.14s ease',
              }}
            >
              <input
                type="checkbox"
                checked={opts[key]}
                onChange={(e) => setOpts((prev) => ({ ...prev, [key]: e.target.checked }))}
                style={{ accentColor: 'var(--accent)' }}
              />
              <span>{t(locale, labelKey)}</span>
            </label>
          ))}
        </div>
      </div>
    </AnimatedModal>
  );
};

interface CreatorCsvExportModalProps {
  open: boolean;
  accounts: AccountProfile[];
  activeAccountKey: string | null;
  locale: ResolvedLocale;
  onConfirm: (accountKey: string, range: 'all' | '30' | '90') => void;
  onClose: () => void;
}

export const CreatorCsvExportModal: React.FC<CreatorCsvExportModalProps> = ({
  open,
  accounts,
  activeAccountKey,
  locale,
  onConfirm,
  onClose,
}) => {
  const [selectedKey, setSelectedKey] = useState<string>(
    () => activeAccountKey || accounts[0]?.accountKey || ''
  );
  const [range, setRange] = useState<'all' | '30' | '90'>('all');

  useEffect(() => {
    if (open) {
      setSelectedKey(activeAccountKey || accounts[0]?.accountKey || '');
      setRange('all');
    }
  }, [open, activeAccountKey, accounts]);

  return (
    <AnimatedModal
      open={open}
      title={
        <>
          <FileSpreadsheet size={15} color="var(--accent)" />
          <span>{t(locale, 'exportCreatorModalTitle')}</span>
        </>
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className="mci-btn" onClick={onClose}>
            {t(locale, 'cancel')}
          </button>
          <button
            type="button"
            className="mci-btn mci-btn-primary"
            disabled={!selectedKey}
            onClick={() => onConfirm(selectedKey, range)}
          >
            <Download size={13} /> {t(locale, 'exportUserCsv')}
          </button>
        </>
      }
    >
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: '0.9231rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
          {t(locale, 'selectExportAccount')}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          {accounts.map((acc) => {
            const isSel = acc.accountKey === selectedKey;
            return (
              <button
                key={acc.accountKey}
                type="button"
                onClick={() => setSelectedKey(acc.accountKey)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '9px 12px',
                  borderRadius: 7,
                  border: `1px solid ${isSel ? 'var(--accent)' : 'var(--border-subtle)'}`,
                  background: isSel ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.14s ease, border-color 0.14s ease',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <User size={15} color={isSel ? 'var(--accent)' : 'var(--text-muted)'} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.9615rem' }}>
                      {acc.nickname || `UID ${acc.uid}`}
                    </div>
                    <div className="tnum" style={{ fontSize: '0.8462rem', color: 'var(--text-muted)' }}>
                      UID {acc.uid} · {getRegionLabel(acc.region, locale)}
                    </div>
                  </div>
                </div>
                {isSel && <Check size={15} color="var(--accent)" />}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 4 }}>
          <span style={{ fontSize: '0.9231rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
            {t(locale, 'exportDateScope')}
          </span>
          <CustomSelect
            value={range}
            align="right"
            options={[
              { value: 'all', label: t(locale, 'rangeAll') },
              { value: '30', label: t(locale, 'range30d') },
              { value: '90', label: t(locale, 'range90d') },
            ]}
            onChange={(v) => setRange(v as 'all' | '30' | '90')}
          />
        </div>
      </div>
    </AnimatedModal>
  );
};
