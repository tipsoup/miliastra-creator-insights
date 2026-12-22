import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ExternalLink, Github, Info, MessageSquare, Minus, Plus, RotateCcw, ShieldCheck, Trash2, X } from 'lucide-react';
import { PROJECT_META } from '../../core/projectMeta';
import type {
  DashboardSnapshot,
  FocusMode,
  FontPreset,
  ThemeMode,
} from '../../core/types';
import { sendRuntimeMessage } from '../../extension/protocol';
import { t, type I18nKeys, type LocaleSetting, type ResolvedLocale } from '../../i18n';
import { clearCustomFont, saveCustomFont } from '../../storage/db';
import { AnimatedModal } from '../../ui/components/AnimatedModal';
import { BrandMark } from '../../ui/components/BrandMark';
import { CustomSelect } from '../../ui/components/CustomSelect';
import { UpdatePanel } from '../../ui/components/UpdatePanel';
import type { Updates } from '../../ui/useUpdates';
import {
  applyFontSetting,
  clampFontSizePx,
  extractFontDisplayName,
  loadAndApplyFontSetting,
} from '../../ui/fontUtils';

interface SettingsPageProps {
  updates: Updates;
  snapshot: DashboardSnapshot;
  locale: ResolvedLocale;
  onRefresh: () => Promise<void>;
}

const THIRD_PARTY_LIBRARIES: ReadonlyArray<{
  name: string;
  license: string;
  url: string;
  usageKey: I18nKeys;
}> = [
  {
    name: 'React',
    license: 'MIT',
    url: 'https://react.dev/',
    usageKey: 'creditsUsageReact',
  },
  {
    name: 'TypeScript',
    license: 'Apache-2.0',
    url: 'https://www.typescriptlang.org/',
    usageKey: 'creditsUsageTs',
  },
  {
    name: 'Vite',
    license: 'MIT',
    url: 'https://vite.dev/',
    usageKey: 'creditsUsageVite',
  },
  {
    name: 'Apache ECharts',
    license: 'Apache-2.0',
    url: 'https://echarts.apache.org/',
    usageKey: 'creditsUsageEcharts',
  },
  {
    name: 'Lucide Icons',
    license: 'ISC',
    url: 'https://lucide.dev/',
    usageKey: 'creditsUsageLucide',
  },
  {
    name: 'pinyin-pro',
    license: 'MIT',
    url: 'https://pinyin-pro.cn/',
    usageKey: 'creditsUsagePinyin',
  },
];

const MAX_FONT_BYTES = 15 * 1024 * 1024;
const FONT_EXT_RE = /\.(ttf|otf|woff2?)$/i;

export const SettingsPage: React.FC<SettingsPageProps> = ({
  updates,
  snapshot,
  locale,
  onRefresh,
}) => {
  const [confirmClearAccount, setConfirmClearAccount] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [showCreditsModal, setShowCreditsModal] = useState(false);
  const [fontError, setFontError] = useState<string | null>(null);
  const [fontSizeDraft, setFontSizeDraft] = useState<number>(() =>
    clampFontSizePx(snapshot.settings.fontSizePx)
  );
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const fontStepperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setFontSizeDraft(clampFontSizePx(snapshot.settings.fontSizePx));
  }, [snapshot.settings.fontSizePx]);

  const applyFontSizeWithAnchor = (nextRaw: number) => {
    const nextSize = clampFontSizePx(nextRaw);
    if (nextSize === fontSizeDraft) return;
    const beforeTop = fontStepperRef.current?.getBoundingClientRect().top ?? null;
    setFontSizeDraft(nextSize);
    applyFontSetting(currentFontPreset, snapshot.settings.customFontFamily, nextSize);
    if (beforeTop !== null) {
      const afterTop = fontStepperRef.current?.getBoundingClientRect().top ?? beforeTop;
      const delta = afterTop - beforeTop;
      if (Math.abs(delta) > 0.5 && window.scrollY > 0) {
        window.scrollBy(0, delta);
      }
    }
    void updateSetting({ fontSizePx: nextSize });
  };

  const updateSetting = async (patch: Partial<DashboardSnapshot['settings']>) => {
    await sendRuntimeMessage({ type: 'SET_SETTINGS', patch });
    await onRefresh();
  };

  const handleFontPresetChange = async (next: FontPreset) => {
    setFontError(null);
    if (next === 'custom') {
      if (currentFontPreset === 'custom' || !snapshot.settings.customFontName) {
        // Trigger native file picker synchronously within user gesture
        fontInputRef.current?.click();
        return;
      }
      await updateSetting({ fontPreset: 'custom' });
      await loadAndApplyFontSetting('custom', snapshot.settings.customFontFamily, snapshot.settings.fontSizePx);
      return;
    }
    applyFontSetting(next, snapshot.settings.customFontFamily, snapshot.settings.fontSizePx);
    await updateSetting({ fontPreset: next });
  };

  const handleFontFilePicked = async (file: File | undefined) => {
    if (!file) return;
    setFontError(null);
    if (!FONT_EXT_RE.test(file.name)) {
      setFontError(t(locale, 'fontFileInvalidType'));
      return;
    }
    if (file.size > MAX_FONT_BYTES) {
      setFontError(t(locale, 'fontFileTooLarge'));
      return;
    }
    const buffer = await file.arrayBuffer();
    const displayName = extractFontDisplayName(buffer, file.name) || file.name;
    await saveCustomFont({
      id: 'active',
      fileName: file.name,
      mimeType: file.type || 'font/ttf',
      data: buffer,
      updatedAt: Date.now(),
    });
    await updateSetting({ fontPreset: 'custom', customFontName: displayName });
    await loadAndApplyFontSetting('custom', snapshot.settings.customFontFamily, snapshot.settings.fontSizePx);
  };

  const handleClearCustomFont = async () => {
    setFontError(null);
    await clearCustomFont();
    applyFontSetting('system', '', snapshot.settings.fontSizePx);
    await updateSetting({ fontPreset: 'system', customFontName: '' });
  };

  const handleClearAccount = async () => {
    if (!snapshot.activeAccount) return;
    await sendRuntimeMessage({
      type: 'CLEAR_ACCOUNT',
      accountKey: snapshot.activeAccount.accountKey,
    });
    setConfirmClearAccount(false);
    await onRefresh();
  };

  const handleClearAll = async () => {
    await sendRuntimeMessage({ type: 'CLEAR_ALL' });
    setConfirmClearAll(false);
    await onRefresh();
  };

  const currentFontPreset = snapshot.settings.fontPreset ?? 'system';
  const currentFontSize = fontSizeDraft;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Explicit Data Safety & Privacy Declaration */}
      <section className="mci-panel" style={{ padding: 18 }}>
        <h3 style={{ margin: '0 0 8px', fontSize: '1.1538rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}>
          <ShieldCheck size={16} color="var(--success)" />
          {t(locale, 'dataSafetyTitle')}
        </h3>
        <p className="mci-selectable" style={{ margin: 0, fontSize: '0.9615rem', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
          {t(locale, 'dataSafetyDesc')}
        </p>
      </section>

      <UpdatePanel updates={updates} locale={locale} />

      <section className="mci-panel" style={{ padding: 18 }}>
        <h3 style={{ margin: '0 0 14px', fontSize: '1.1538rem', fontWeight: 700 }}>
          {t(locale, 'settingsPrefSection')}
        </h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, fontSize: '1rem' }}>
          {/* Font size - / + stepper at top of Appearance card with fixed-px box & scroll anchoring */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, minHeight: 34 }}>
            <div style={{ fontWeight: 600 }}>{t(locale, 'fontSizeLabel')}</div>
            <div
              ref={fontStepperRef}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '12px',
              }}
            >
              <div className="mci-segmented" style={{ padding: 2, gap: 2 }}>
                <button
                  type="button"
                  className="mci-seg-btn"
                  disabled={currentFontSize <= 11}
                  aria-label="Decrease font size"
                  style={{
                    width: 28,
                    height: 26,
                    padding: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: currentFontSize <= 11 ? 0.35 : 1,
                    cursor: currentFontSize <= 11 ? 'default' : 'pointer',
                  }}
                  onClick={() => applyFontSizeWithAnchor(currentFontSize - 1)}
                >
                  <Minus size={13} />
                </button>
                <span
                  className="tnum"
                  style={{
                    width: 44,
                    textAlign: 'center',
                    fontWeight: 700,
                    fontSize: '12.5px',
                    color: 'var(--text-primary)',
                    lineHeight: '26px',
                  }}
                >
                  {currentFontSize}px
                </span>
                <button
                  type="button"
                  className="mci-seg-btn"
                  disabled={currentFontSize >= 17}
                  aria-label="Increase font size"
                  style={{
                    width: 28,
                    height: 26,
                    padding: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: currentFontSize >= 17 ? 0.35 : 1,
                    cursor: currentFontSize >= 17 ? 'default' : 'pointer',
                  }}
                  onClick={() => applyFontSizeWithAnchor(currentFontSize + 1)}
                >
                  <Plus size={13} />
                </button>
              </div>
              <button
                type="button"
                className="mci-btn"
                title={t(locale, 'fontSizeReset')}
                disabled={currentFontSize === 13}
                style={{
                  width: 30,
                  height: 30,
                  padding: 0,
                  justifyContent: 'center',
                  opacity: currentFontSize === 13 ? 0.4 : 1,
                  cursor: currentFontSize === 13 ? 'default' : 'pointer',
                }}
                onClick={() => applyFontSizeWithAnchor(13)}
              >
                <RotateCcw size={13} />
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600 }}>{t(locale, 'settingsThemeLabel')}</div>
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
                {t(locale, 'settingsThemeDesc')}
              </div>
            </div>
            <CustomSelect
              align="right"
              value={snapshot.settings.theme}
              options={[
                { value: 'system', label: t(locale, 'themeSystem') },
                { value: 'light', label: t(locale, 'themeLight') },
                { value: 'dark', label: t(locale, 'themeDark') },
              ]}
              onChange={(v) => void updateSetting({ theme: v as ThemeMode })}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600 }}>{t(locale, 'settingsLangLabel')}</div>
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
                {t(locale, 'settingsLangDesc')}
              </div>
            </div>
            <CustomSelect
              align="right"
              value={snapshot.settings.locale ?? 'auto'}
              options={[
                { value: 'auto', label: 'Auto' },
                { value: 'zh-CN', label: '简体中文' },
                { value: 'zh-TW', label: '繁體中文' },
                { value: 'en', label: 'English' },
                { value: 'ja', label: '日本語' },
                { value: 'ko', label: '한국어' },
                { value: 'ru', label: 'Русский' },
                { value: 'fr', label: 'Français' },
                { value: 'de', label: 'Deutsch' },
                { value: 'es', label: 'Español' },
                { value: 'pt', label: 'Português' },
              ]}
              onChange={(v) => void updateSetting({ locale: v as LocaleSetting })}
            />
          </div>

          {/* Font preset row — dropdown stays anchored in place without shifting */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 600 }}>{t(locale, 'fontSettingLabel')}</div>
                <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
                  {t(locale, 'fontFileHint')}
                </div>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <CustomSelect
                  align="right"
                  allowReselect
                  value={currentFontPreset}
                  options={[
                    { value: 'system', label: t(locale, 'fontSystem') },
                    { value: 'mono', label: t(locale, 'fontMono') },
                    { value: 'serif', label: t(locale, 'fontSerif') },
                    {
                      value: 'custom',
                      label: snapshot.settings.customFontName
                        ? `${t(locale, 'fontCustom')} (${snapshot.settings.customFontName})`
                        : t(locale, 'fontCustom'),
                    },
                  ]}
                  onChange={(v) => void handleFontPresetChange(v as FontPreset)}
                />
                {snapshot.settings.customFontName && (
                  <button
                    type="button"
                    className="mci-btn"
                    title={t(locale, 'clearSelection')}
                    style={{ padding: '5px 7px' }}
                    onClick={() => void handleClearCustomFont()}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            <input
              ref={fontInputRef}
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              style={{ display: 'none' }}
              onChange={(e) => {
                void handleFontFilePicked(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            {fontError && (
              <div style={{ fontSize: '0.9231rem', color: 'var(--danger)' }}>{fontError}</div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600 }}>{t(locale, 'tierAccentLabel')}</div>
            </div>
            <input
              type="checkbox"
              checked={snapshot.settings.tierAccentEnabled ?? true}
              onChange={(e) =>
                void updateSetting({ tierAccentEnabled: e.target.checked })
              }
              style={{ width: 17, height: 17, accentColor: 'var(--accent)', cursor: 'pointer' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600 }}>{t(locale, 'settingsInPageLabel')}</div>
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
                {t(locale, 'settingsInPageDesc')}
              </div>
            </div>
            <input
              type="checkbox"
              checked={snapshot.settings.inPageLinkEnabled ?? true}
              onChange={(e) =>
                void updateSetting({ inPageLinkEnabled: e.target.checked })
              }
              style={{ width: 17, height: 17, accentColor: 'var(--accent)', cursor: 'pointer' }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600 }}>{t(locale, 'settingsDelayLabel')}</div>
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
                {t(locale, 'settingsDelayDesc')}
              </div>
            </div>
            <CustomSelect
              align="right"
              value={String(snapshot.settings.stageDetailDelayMs)}
              options={[
                { value: '500', label: '500 ms' },
                { value: '600', label: t(locale, 'delay600Default') },
                { value: '800', label: '800 ms' },
                { value: '1200', label: '1200 ms' },
              ]}
              onChange={(v) => void updateSetting({ stageDetailDelayMs: Number(v) })}
            />
          </div>

          {/* Sync cooldown settings (#8) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600 }}>{t(locale, 'settingsCooldownBasicLabel')}</div>
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
                {t(locale, 'settingsCooldownBasicDesc')}
              </div>
            </div>
            <CustomSelect
              align="right"
              value={String(snapshot.settings.syncCooldownSec ?? 60)}
              options={[
                { value: '0', label: t(locale, 'cooldownUnlimited') },
                { value: '30', label: t(locale, 'cooldown30s') },
                { value: '60', label: t(locale, 'cooldown60s') },
                { value: '120', label: t(locale, 'cooldown120s') },
              ]}
              onChange={(v) => void updateSetting({ syncCooldownSec: Number(v) })}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 600 }}>{t(locale, 'settingsCooldownFullLabel')}</div>
              <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
                {t(locale, 'settingsCooldownFullDesc')}
              </div>
            </div>
            <CustomSelect
              align="right"
              value={String(snapshot.settings.fullSyncCooldownSec ?? 300)}
              options={[
                { value: '0', label: t(locale, 'cooldownUnlimited') },
                { value: '120', label: t(locale, 'cooldown120s') },
                { value: '300', label: t(locale, 'cooldown300s') },
                { value: '600', label: t(locale, 'cooldown600s') },
              ]}
              onChange={(v) => void updateSetting({ fullSyncCooldownSec: Number(v) })}
            />
          </div>
        </div>

        {/* Collapsible Secondary Menu: Reviewer Privacy Options */}
        <details
          style={{
            marginTop: 16,
            paddingTop: 12,
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <summary
            style={{
              cursor: 'pointer',
              fontSize: '0.9615rem',
              fontWeight: 600,
              color: 'var(--text-secondary)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <ChevronDown size={14} />
            {t(locale, 'privacySubmenuTitle')}
          </summary>
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10, paddingLeft: 6 }}>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.9615rem', cursor: 'pointer' }}>
              <span>{t(locale, 'showReviewerIpLabel')}</span>
              <input
                type="checkbox"
                checked={snapshot.settings.showReviewerIp ?? false}
                onChange={(e) => void updateSetting({ showReviewerIp: e.target.checked })}
                style={{ accentColor: 'var(--accent)' }}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.9615rem', cursor: 'pointer' }}>
              <span>{t(locale, 'showReviewerAvatarLabel')}</span>
              <input
                type="checkbox"
                checked={snapshot.settings.showReviewerAvatar ?? false}
                onChange={(e) =>
                  void updateSetting({ showReviewerAvatar: e.target.checked })
                }
                style={{ accentColor: 'var(--accent)' }}
              />
            </label>
          </div>
        </details>

        {/* Focus Mode at the bottom of Appearance, Language & Display Preferences */}
        <div
          style={{
            marginTop: 16,
            paddingTop: 14,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            fontSize: '1rem',
          }}
        >
          <div>
            <div style={{ fontWeight: 600 }}>{t(locale, 'focusModeLabel')}</div>
            <div style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
              {t(locale, 'focusModeDesc')}
            </div>
          </div>
          <CustomSelect
            align="right"
            value={snapshot.settings.focusMode ?? 'unique_only'}
            options={[
              { value: 'unique_only', label: t(locale, 'focusModeUnique') },
              { value: 'full', label: t(locale, 'focusModeFull') },
            ]}
            onChange={(v) => void updateSetting({ focusMode: v as FocusMode })}
          />
        </div>
      </section>

      {/* Danger Zone */}
      <section className="mci-panel" style={{ padding: 18 }}>
        <h3 style={{ margin: '0 0 10px', fontSize: '1.1538rem', fontWeight: 700, color: 'var(--danger)' }}>
          {t(locale, 'settingsDangerTitle')}
        </h3>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {snapshot.activeAccount && (!confirmClearAccount ? (
            <button
              type="button"
              className="mci-btn mci-btn-danger"
              onClick={() => setConfirmClearAccount(true)}
            >
              <Trash2 size={14} /> {t(locale, 'settingsClearAccount')}
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.9231rem', color: 'var(--danger)', fontWeight: 600 }}>
                {t(locale, 'settingsClearAccount')} ({snapshot.activeAccount.nickname || snapshot.activeAccount.uid})?
              </span>
              <button
                type="button"
                className="mci-btn mci-btn-danger"
                onClick={() => void handleClearAccount()}
              >
                {t(locale, 'settingsClearAllBtn')}
              </button>
              <button
                type="button"
                className="mci-btn"
                onClick={() => setConfirmClearAccount(false)}
              >
                {t(locale, 'cancel')}
              </button>
            </div>
          ))}
          {!confirmClearAll ? (
            <button
              type="button"
              className="mci-btn mci-btn-danger"
              onClick={() => setConfirmClearAll(true)}
            >
              <Trash2 size={14} /> {t(locale, 'settingsClearAll')}
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: '0.9231rem', color: 'var(--danger)', fontWeight: 600 }}>
                {t(locale, 'settingsClearAllConfirm')}
              </span>
              <button
                type="button"
                className="mci-btn mci-btn-danger"
                onClick={() => void handleClearAll()}
              >
                {t(locale, 'settingsClearAllBtn')}
              </button>
              <button
                type="button"
                className="mci-btn"
                onClick={() => setConfirmClearAll(false)}
              >
                {t(locale, 'cancel')}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Project About & Open-Source Credits Footer */}
      <footer
        className="mci-panel"
        style={{
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
          <BrandMark size={18} />
          <span style={{ fontWeight: 600, fontSize: '0.9615rem' }}>
            {t(locale, 'appName')}
          </span>
          <span className="tnum mci-pill-badge mci-pill-info">
            v{PROJECT_META.version}
          </span>
          <span className="mci-pill-badge mci-pill-exact">
            {PROJECT_META.license} License
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {PROJECT_META.authorGithubUrl && (
            <a
              href={PROJECT_META.authorGithubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mci-btn"
              style={{ textDecoration: 'none' }}
            >
              <Github size={13} />
              <span>{PROJECT_META.authorName || 'GitHub'}</span>
              <ExternalLink size={11} />
            </a>
          )}
          {PROJECT_META.repositoryUrl && (
            <a
              href={PROJECT_META.repositoryUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mci-btn"
              style={{ textDecoration: 'none' }}
            >
              <span>GitHub</span>
              <ExternalLink size={11} />
            </a>
          )}
          {PROJECT_META.issuesUrl && (
            <a
              href={PROJECT_META.issuesUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mci-btn"
              style={{ textDecoration: 'none' }}
            >
              <MessageSquare size={13} />
              <span>{t(locale, 'reportIssue')}</span>
              <ExternalLink size={11} />
            </a>
          )}
          <button
            type="button"
            className="mci-btn"
            onClick={() => setShowCreditsModal(true)}
          >
            <Info size={13} />
            {t(locale, 'openSourceTitle')}
          </button>
        </div>
      </footer>

      <AnimatedModal
        open={showCreditsModal}
        title={t(locale, 'openSourceTitle')}
        onClose={() => setShowCreditsModal(false)}
      >
        <div style={{ padding: 16 }}>
          <p style={{ margin: '0 0 12px', fontSize: '0.9615rem', color: 'var(--text-secondary)' }}>
            {t(locale, 'openSourceDesc')}
          </p>
          <table className="mci-table">
            <thead>
              <tr>
                <th>{t(locale, 'creditsColProject')}</th>
                <th>{t(locale, 'creditsColLicense')}</th>
                <th>{t(locale, 'creditsColRole')}</th>
              </tr>
            </thead>
            <tbody>
              {THIRD_PARTY_LIBRARIES.map((lib) => (
                <tr key={lib.name}>
                  <td style={{ fontWeight: 600 }}>
                    <a
                      href={lib.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        color: 'var(--accent)',
                        textDecoration: 'underline',
                        textUnderlineOffset: 3,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {lib.name}
                      <ExternalLink size={11} />
                    </a>
                  </td>
                  <td>
                    <span className="mci-pill-badge mci-pill-info">{lib.license}</span>
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>{t(locale, lib.usageKey)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AnimatedModal>
    </div>
  );
};
