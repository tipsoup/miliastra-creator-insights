import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Download, Pin, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { formatMetricPoint } from '../core/precision';
import type { DashboardSnapshot, ThemeMode } from '../core/types';
import { sendRuntimeMessage } from '../extension/protocol';
import { getUserMetricLabel, resolveLocale, t } from '../i18n';
import { AccountDropdown } from '../ui/components/AccountDropdown';
import { BrandMark } from '../ui/components/BrandMark';
import { DeltaValue } from '../ui/components/DeltaValue';
import { createAreaGradient, EChart, getChartPalette } from '../ui/components/EChart';
import { HealthBanner } from '../ui/components/HealthBanner';
import { StageCover } from '../ui/components/StageCover';
import { SubscriberHelpTrigger } from '../ui/components/SubscriberHelpTrigger';
import { ThemeToggle } from '../ui/components/ThemeToggle';
import { TrustBadge } from '../ui/components/TrustBadge';
import { loadAndApplyFontSetting } from '../ui/fontUtils';
import { useTheme } from '../ui/useTheme';
import { useUpdates } from '../ui/useUpdates';

const KPI_KEYS = [
  'METRIC_USER_TYPE_STAGE_HOT_SCORE_TOTAL',
  'METRIC_USER_TYPE_STAGE_TOTAL_HOT_RANK',
  'METRIC_USER_TYPE_AVG_STAGE_GOOD_RATE',
  'METRIC_USER_TYPE_PLAY_SCALE_CUMULATIVE',
] as const;

export const PopupApp: React.FC = () => {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [statusNote, setStatusNote] = useState<{ text: string; isError?: boolean } | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [cooldownTick, setCooldownTick] = useState<number>(0);

  const loadSnapshot = useCallback(async (accountKey?: string | null) => {
    let resp = await sendRuntimeMessage<DashboardSnapshot>({
      type: 'GET_STATE',
      accountKey,
    });
    if (!resp.ok || !resp.data) {
      await new Promise((r) => setTimeout(r, 250));
      resp = await sendRuntimeMessage<DashboardSnapshot>({
        type: 'GET_STATE',
        accountKey,
      });
    }
    if (resp.ok && resp.data) {
      setSnapshot(resp.data);
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
  }, [loadSnapshot]);

  const themeMode: ThemeMode = snapshot?.settings.theme ?? 'system';
  const resolvedTheme = useTheme(themeMode);
  const locale = resolveLocale(snapshot?.settings.locale ?? 'auto');
  const updates = useUpdates();
  const isMinimal = (snapshot?.settings.focusMode ?? 'unique_only') === 'unique_only';

  const pinnedStages = useMemo(() => {
    const activeKey = snapshot?.activeAccount?.accountKey ?? '';
    const all = snapshot?.settings.pinnedSidebarStages ?? [];
    const stageMap = new Map((snapshot?.stages ?? []).map((s) => [s.stageId, s]));
    return all
      .filter((p) => p.accountKey === activeKey && stageMap.has(p.stageId))
      .sort((a, b) => a.order - b.order)
      .map((p) => stageMap.get(p.stageId)!);
  }, [snapshot?.settings.pinnedSidebarStages, snapshot?.stages, snapshot?.activeAccount?.accountKey]);

  useEffect(() => {
    void loadAndApplyFontSetting(
      snapshot?.settings.fontPreset,
      snapshot?.settings.customFontFamily,
      snapshot?.settings.fontSizePx
    );
    const tierAccent = snapshot?.settings.tierAccentEnabled ?? true;
    const lv = snapshot?.creatorLevel?.level ?? 0;
    if (tierAccent && lv > 0) {
      document.documentElement.setAttribute('data-tier', String(Math.min(5, lv)));
      document.documentElement.setAttribute('data-tier-accent', 'on');
    } else {
      document.documentElement.removeAttribute('data-tier');
      document.documentElement.removeAttribute('data-tier-accent');
    }
  }, [
    snapshot?.settings.fontPreset,
    snapshot?.settings.customFontFamily,
    snapshot?.settings.customFontName,
    snapshot?.settings.fontSizePx,
    snapshot?.settings.tierAccentEnabled,
    snapshot?.creatorLevel,
  ]);

  useEffect(() => {
    if (!statusNote || statusNote.isError) return;
    const timer = setTimeout(() => setStatusNote(null), 3200);
    return () => clearTimeout(timer);
  }, [statusNote]);

  useEffect(() => {
    if (!cooldownUntil) return;
    setCooldownTick(Date.now());
    const id = setInterval(() => {
      const now = Date.now();
      if (now >= cooldownUntil) {
        setCooldownUntil(null);
        setStatusNote(null);
      } else {
        setCooldownTick(now);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [cooldownUntil]);

  const handleThemeChange = async (next: ThemeMode) => {
    await sendRuntimeMessage({ type: 'SET_SETTINGS', patch: { theme: next } });
    setSnapshot((prev) =>
      prev ? { ...prev, settings: { ...prev.settings, theme: next } } : prev
    );
  };

  const handleAccountChange = async (accountKey: string) => {
    await sendRuntimeMessage({
      type: 'SET_SETTINGS',
      patch: { activeAccountKey: accountKey },
    });
    await loadSnapshot(accountKey);
  };

  const handleSync = async () => {
    setSyncing(true);
    setStatusNote(null);
    setCooldownUntil(null);
    const res = await sendRuntimeMessage({ type: 'TRIGGER_SYNC' });
    setSyncing(false);
    if (!res.ok) {
      if (res.cooldownUntil && res.cooldownUntil > Date.now()) {
        setCooldownUntil(res.cooldownUntil);
      } else {
        setStatusNote({ text: t(locale, 'syncFailed'), isError: true });
      }
    } else {
      setStatusNote({
        text: res.noChange ? t(locale, 'syncNoChange') : t(locale, 'syncSuccess'),
      });
      await loadSnapshot();
    }
  };

  const handleQuickExport = async () => {
    const res = await sendRuntimeMessage({ type: 'EXPORT_BACKUP' });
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
  };

  const openDashboard = (route?: string) => {
    const target = route ?? (isMinimal ? '#/subscribers' : '#/overview');
    void sendRuntimeMessage({ type: 'OPEN_DASHBOARD', route: target });
  };

  const handleAddAnchor = async (
    date: string,
    absoluteCount: number,
    note?: string,
    source: 'manual' | 'probe' = 'manual'
  ) => {
    if (!snapshot?.activeAccount) return;
    await sendRuntimeMessage({
      type: 'ADD_ANCHOR',
      accountKey: snapshot.activeAccount.accountKey,
      date,
      absoluteCount,
      note,
      source,
    });
    await loadSnapshot(snapshot.activeAccount.accountKey);
  };

  const handleDeleteAnchor = async (anchorId: string) => {
    await sendRuntimeMessage({ type: 'DELETE_ANCHOR', anchorId });
    await loadSnapshot(snapshot?.activeAccount?.accountKey);
  };

  const latestDay = snapshot?.dailyUser[snapshot.dailyUser.length - 1] ?? null;
  const stitched = snapshot?.stitchedSubscribers ?? null;

  const sparklineOption = useMemo(() => {
    const palette = getChartPalette(resolvedTheme);
    const pts = (stitched?.points ?? []).filter((p) => p.isValid).slice(-14);
    const dates = pts.map((p) => p.date.slice(5));
    const vals = pts.map((p) =>
      stitched?.hasAnchor ? p.absoluteCount : p.relativeValue
    );

    return {
      grid: { left: 6, right: 6, top: 8, bottom: 18, containLabel: false },
      tooltip: {
        trigger: 'axis',
        backgroundColor: palette.tooltipBg,
        borderColor: palette.tooltipBorder,
        textStyle: { color: palette.tooltipText, fontSize: 11 },
        formatter: (params: unknown) => {
          const arr = Array.isArray(params) ? params : [params];
          const p = arr[0] as { dataIndex?: number };
          const item = p?.dataIndex !== undefined ? pts[p.dataIndex] : null;
          if (!item) return '';
          const valLabel =
            item.absoluteCount !== null
              ? `${t(locale, 'subscriberTitle')}: <b>${item.absoluteCount}</b>`
              : `${t(locale, 'subscriberSpanPrefix')}: <b>+${item.relativeValue ?? 0}</b>`;
          const deltaLabel =
            item.dailyDelta !== null
              ? `${t(locale, 'dailyChange')}: ${item.dailyDelta >= 0 ? '+' : ''}${item.dailyDelta}`
              : '';
          return `${item.date}<br/>${valLabel}${deltaLabel ? `<br/>${deltaLabel}` : ''}`;
        },
      },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: palette.text, fontSize: 10, interval: 'auto' },
      },
      yAxis: {
        type: 'value',
        show: false,
        scale: true,
      },
      series: [
        {
          id: 'popup-spark',
          type: 'line',
          data: vals,
          smooth: 0.2,
          showSymbol: dates.length <= 2,
          symbol: 'circle',
          symbolSize: 5,
          lineStyle: { width: 2, color: palette.accent },
          itemStyle: { color: palette.accent },
          areaStyle: { color: createAreaGradient(palette.accentRgb, 0.26) },
        },
      ],
    };
  }, [stitched, resolvedTheme, locale]);

  return (
    <div style={{ padding: '12px 14px 10px', display: 'flex', flexDirection: 'column', gap: 10 }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          paddingBottom: 8,
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <BrandMark size={26} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '1rem', lineHeight: 1.2 }}>
              {t(locale, 'appName')}
            </div>
            {snapshot && snapshot.accounts.length > 0 ? (
              <div style={{ marginTop: 2 }}>
                <AccountDropdown
                  accounts={snapshot.accounts}
                  activeKey={snapshot.activeAccount?.accountKey ?? null}
                  locale={locale}
                  onChange={(k) => void handleAccountChange(k)}
                  compact
                />
              </div>
            ) : (
              <div style={{ fontSize: '0.8462rem', color: 'var(--text-muted)' }}>
                {t(locale, 'appSubtitle')}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {updates.notify && updates.version && (
            <button type="button" className="mci-update-indicator"
              title={t(locale, 'updateAvailable', { version: updates.version })}
              aria-label={t(locale, 'updateAvailable', { version: updates.version })}
              onClick={() => openDashboard('#/settings')}>
              <span className="mci-update-dot" />
            </button>
          )}
          <ThemeToggle mode={themeMode} onChange={handleThemeChange} locale={locale} compact />
          <button
            type="button"
            className="mci-btn"
            style={{ padding: '5px 8px' }}
            title={t(locale, 'syncNow')}
            disabled={syncing}
            onClick={() => void handleSync()}
          >
            <RefreshCw size={13} className={syncing ? 'mci-spin' : ''} />
          </button>
          <button
            type="button"
            className="mci-btn mci-btn-primary"
            style={{ padding: '5px 9px', fontSize: '0.8846rem' }}
            onClick={() => openDashboard()}
          >
            {t(locale, 'fullDashboard')}
            <ArrowUpRight size={13} />
          </button>
        </div>
      </header>

      {(cooldownUntil && cooldownUntil > (cooldownTick || Date.now()) ? (
        <div
          className="tnum"
          style={{
            fontSize: '0.8846rem',
            padding: '5px 9px',
            borderRadius: 6,
            background: 'var(--danger-soft)',
            color: 'var(--danger)',
          }}
        >
          {t(locale, 'syncCooldownRemaining', {
            sec: Math.max(1, Math.ceil((cooldownUntil - (cooldownTick || Date.now())) / 1000)),
          })}
        </div>
      ) : statusNote ? (
        <div
          style={{
            fontSize: '0.8846rem',
            padding: '5px 9px',
            borderRadius: 6,
            background: statusNote.isError ? 'var(--danger-soft)' : 'var(--accent-soft)',
            color: statusNote.isError ? 'var(--danger)' : 'var(--accent)',
          }}
        >
          {statusNote.text}
        </div>
      ) : null)}

      {snapshot && snapshot.healthLogs.length > 0 && (
        <HealthBanner
          logs={snapshot.healthLogs}
          locale={locale}
          compact
          onViewDetails={() => openDashboard('#/archive')}
        />
      )}

      {!snapshot || !snapshot.activeAccount ? (
        <div className="mci-panel" style={{ padding: 18, textAlign: 'center' }}>
          <div style={{ fontWeight: 600, fontSize: '1.0385rem', marginBottom: 6 }}>
            {t(locale, 'noAccountTitle')}
          </div>
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.9231rem', marginBottom: 14 }}>
            {t(locale, 'noAccountDesc')}
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
            <button
              type="button"
              className="mci-btn mci-btn-primary"
              onClick={() => void handleSync()}
              disabled={syncing}
            >
              {t(locale, 'trySync')}
            </button>
            <button
              type="button"
              className="mci-btn"
              onClick={() => openDashboard('#/archive')}
            >
              {t(locale, 'importBackup')}
            </button>
          </div>
        </div>
      ) : (
        <>
          <section
            className="mci-panel-interactive"
            style={{ padding: '11px 13px', cursor: 'pointer' }}
            onClick={() => openDashboard('#/subscribers')}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--text-secondary)', fontWeight: 600, fontSize: '0.9231rem' }}>
                <Users size={13} />
                <span>{t(locale, 'subscriberTitle')}</span>
              </div>
              {stitched && <TrustBadge level={stitched.overallTrust} locale={locale} />}
            </div>

            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
              <div style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 3 }}>
                <span className="tnum" style={{ fontSize: '1.6923rem', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.08 }}>
                  {stitched
                    ? stitched.latestAbsoluteCount !== null
                      ? `${stitched.latestAbsoluteCount}`
                      : stitched.total30DaySpan !== null
                      ? `+${stitched.total30DaySpan}`
                      : '-'
                    : '-'}
                </span>
                <SubscriberHelpTrigger
                  locale={locale}
                  stitched={stitched}
                  anchors={snapshot.anchors}
                  onAddAnchor={handleAddAnchor}
                  onDeleteAnchor={handleDeleteAnchor}
                  size={14}
                />
              </div>
              {stitched?.latestDelta !== null && stitched?.latestDelta !== undefined && (
                <DeltaValue
                  delta={stitched.latestDelta}
                  prefix={t(locale, 'subscriberDailyDelta')}
                  fontSize={11.5}
                />
              )}
            </div>

            <EChart option={sparklineOption} height={82} theme={resolvedTheme} />
          </section>

          {isMinimal ? (
            <section
              className="mci-panel"
              style={{
                padding: '9px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                fontSize: '0.9231rem',
              }}
            >
              <span
                className="tnum"
                style={{ color: 'var(--text-secondary)', cursor: 'pointer' }}
                onClick={() => openDashboard('#/archive')}
              >
                {t(locale, 'archivedDays', { count: snapshot.dailyUser.length })}
              </span>
              {snapshot.creatorLevel && snapshot.creatorLevel.level > 0 && (
                <button
                  type="button"
                  className="mci-btn"
                  style={{ padding: '3px 8px', fontSize: '0.8846rem' }}
                  onClick={() => openDashboard('#/rights')}
                >
                  Lv.{snapshot.creatorLevel.level} {snapshot.creatorLevel.levelName}
                </button>
              )}
            </section>
          ) : (
            <>
              <section
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                }}
              >
                {KPI_KEYS.map((key) => {
                  const fmt = formatMetricPoint(latestDay?.metrics[key], locale);
                  return (
                    <div
                      key={key}
                      className="mci-panel-interactive"
                      style={{ padding: '9px 11px', cursor: 'pointer' }}
                      title={`${fmt.exactDisplay} (${fmt.exactDeltaDisplay})`}
                      onClick={() => openDashboard('#/overview')}
                    >
                      <div style={{ fontSize: '0.8462rem', color: 'var(--text-muted)', marginBottom: 3 }}>
                        {getUserMetricLabel(key, locale)}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'baseline',
                          justifyContent: 'space-between',
                          gap: 4,
                        }}
                      >
                        <span className="tnum" style={{ fontSize: '1.2308rem', fontWeight: 700 }}>
                          {fmt.exactDisplay}
                        </span>
                        <DeltaValue
                          delta={fmt.numericDelta}
                          display={fmt.exactDeltaDisplay}
                          fontSize={11}
                        />
                      </div>
                    </div>
                  );
                })}
              </section>

              {pinnedStages.length > 0 && (
                <section className="mci-panel" style={{ padding: '9px 11px' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 7,
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontWeight: 600,
                        fontSize: '0.9231rem',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      <Pin size={12} color="var(--accent)" />
                      {t(locale, 'pinnedStagesTitle')} ({pinnedStages.length})
                    </span>
                    <button
                      type="button"
                      className="mci-btn"
                      style={{ padding: '2px 8px', fontSize: '0.8462rem' }}
                      onClick={() => openDashboard('#/stages')}
                    >
                      {t(locale, 'enterStagesDetail')}
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {pinnedStages.map((st) => {
                      const hot = formatMetricPoint(
                        st.latestStats.METRIC_STAGE_TYPE_STAGE_HOT_SCORE,
                        locale
                      );
                      const good = formatMetricPoint(
                        st.latestStats.METRIC_STAGE_TYPE_GOOD_RATE,
                        locale
                      );
                      return (
                        <div
                          key={st.stageId}
                          className="mci-panel-interactive"
                          style={{
                            padding: '6px 8px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 9,
                            cursor: 'pointer',
                          }}
                          onClick={() => openDashboard(`#/stages/${st.stageId}`)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                            <StageCover
                              coverUrl={st.coverUrl}
                              stageName={st.stageName}
                              width={46}
                              height={28}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 600,
                                  fontSize: '0.9231rem',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                }}
                              >
                                {st.stageName}
                              </div>
                              <div className="tnum" style={{ fontSize: '0.8462rem', color: 'var(--text-muted)' }}>
                                {hot.display} · {good.exactDisplay}
                              </div>
                            </div>
                          </div>
                          <ArrowUpRight size={13} color="var(--text-muted)" />
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}

      <footer
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '0.8462rem',
          color: 'var(--text-muted)',
          paddingTop: 4,
          borderTop: '1px solid var(--border-subtle)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <ShieldCheck size={12} />
          {t(locale, 'localOnlyFooter')}
        </span>
        <button
          type="button"
          className="mci-btn"
          style={{ padding: '3px 8px', fontSize: '0.8462rem' }}
          onClick={() => void handleQuickExport()}
        >
          <Download size={12} />
          JSON
        </button>
      </footer>
    </div>
  );
};
