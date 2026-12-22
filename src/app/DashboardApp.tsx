import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  Archive,
  Award,
  BarChart3,
  Gamepad2,
  Globe,
  Pin,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type { DashboardSnapshot, FocusMode, PinnedSidebarStage, ThemeMode } from '../core/types';
import { sendRuntimeMessage } from '../extension/protocol';
import { resolveLocale, t, type LocaleSetting } from '../i18n';
import { AccountDropdown } from '../ui/components/AccountDropdown';
import { BrandMark } from '../ui/components/BrandMark';
import { CustomSelect } from '../ui/components/CustomSelect';
import { HealthBanner } from '../ui/components/HealthBanner';
import { StageCover } from '../ui/components/StageCover';
import { SyncSplitButton } from '../ui/components/SyncSplitButton';
import { ThemeToggle } from '../ui/components/ThemeToggle';
import { setStageDragPreview } from '../ui/dragPreview';
import { loadAndApplyFontSetting } from '../ui/fontUtils';
import { useTheme } from '../ui/useTheme';
import { useUpdates } from '../ui/useUpdates';
import { runViewTransition } from '../ui/viewTransition';
import { ArchivePage } from './pages/ArchivePage';
import { OverviewPage } from './pages/OverviewPage';
import { RightsPage } from './pages/RightsPage';
import { SettingsPage } from './pages/SettingsPage';
import { StageDetailPage } from './pages/StageDetailPage';
import { StagesPage } from './pages/StagesPage';
import { SubscribersPage } from './pages/SubscribersPage';

type RouteState =
  | { page: 'overview' }
  | { page: 'subscribers' }
  | { page: 'stages' }
  | { page: 'stageDetail'; stageId: string; initialMetric?: string }
  | { page: 'rights' }
  | { page: 'archive' }
  | { page: 'settings' };

function parseHashRoute(hash: string): RouteState {
  const clean = hash.replace(/^#/, '');
  const [pathPart, queryPart] = clean.split('?');
  const params = new URLSearchParams(queryPart ?? '');
  if (pathPart.startsWith('/subscribers')) return { page: 'subscribers' };
  if (pathPart.startsWith('/stages/')) {
    return {
      page: 'stageDetail',
      stageId: decodeURIComponent(pathPart.slice('/stages/'.length)),
      initialMetric: params.get('metric') || undefined,
    };
  }
  if (pathPart.startsWith('/stages')) return { page: 'stages' };
  if (pathPart.startsWith('/rights')) return { page: 'rights' };
  if (pathPart.startsWith('/archive')) return { page: 'archive' };
  if (pathPart.startsWith('/settings')) return { page: 'settings' };
  return { page: 'overview' };
}

export const DashboardApp: React.FC = () => {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [route, setRoute] = useState<RouteState>(() => parseHashRoute(window.location.hash));
  const [rangeDays, setRangeDays] = useState<number | 'all'>(30);
  const [syncing, setSyncing] = useState(false);
  const [fullSyncing, setFullSyncing] = useState(false);
  const [lastFullSyncAt, setLastFullSyncAt] = useState<number | undefined>(undefined);
  const [syncMessage, setSyncMessage] = useState<{ text: string; isError?: boolean } | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [cooldownTick, setCooldownTick] = useState<number>(0);
  const [transitionStageId, setTransitionStageId] = useState<string | null>(null);
  const [sidebarDragOver, setSidebarDragOver] = useState(false);
  const [draggingPinId, setDraggingPinId] = useState<string | null>(null);
  const [pinDropIndex, setPinDropIndex] = useState<number | null>(null);
  const settingsNavBtnRef = useRef<HTMLButtonElement | null>(null);
  const [fullModeTipPos, setFullModeTipPos] = useState<{ top: number; left: number } | null>(null);

  const loadSnapshot = useCallback(async (accountKey?: string | null) => {
    let resp = await sendRuntimeMessage<DashboardSnapshot>({
      type: 'GET_STATE',
      accountKey,
    });
    if (!resp.ok || !resp.data) {
      await new Promise((r) => setTimeout(r, 260));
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
    const onHash = () => setRoute(parseHashRoute(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [loadSnapshot]);

  const themeMode: ThemeMode = snapshot?.settings.theme ?? 'system';
  const resolvedTheme = useTheme(themeMode);
  const localeSetting: LocaleSetting = snapshot?.settings.locale ?? 'auto';
  const locale = resolveLocale(localeSetting);
  const updates = useUpdates();
  const tierAccentEnabled = snapshot?.settings.tierAccentEnabled ?? true;
  const creatorLevel = snapshot?.creatorLevel ?? null;
  const focusMode: FocusMode = snapshot?.settings.focusMode ?? 'unique_only';

  useEffect(() => {
    document.title = t(locale, 'appName');
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    void loadAndApplyFontSetting(
      snapshot?.settings.fontPreset,
      snapshot?.settings.customFontFamily,
      snapshot?.settings.fontSizePx
    );
    if (tierAccentEnabled && creatorLevel && creatorLevel.level > 0) {
      document.documentElement.setAttribute('data-tier', String(Math.min(5, creatorLevel.level)));
      document.documentElement.setAttribute('data-tier-accent', 'on');
    } else {
      document.documentElement.removeAttribute('data-tier');
      document.documentElement.removeAttribute('data-tier-accent');
    }
  }, [
    tierAccentEnabled,
    creatorLevel,
    snapshot?.settings.fontPreset,
    snapshot?.settings.customFontFamily,
    snapshot?.settings.customFontName,
    snapshot?.settings.fontSizePx,
  ]);

  // Auto-dismiss transient sync success text while keeping errors visible (#16)
  useEffect(() => {
    if (!syncMessage || syncMessage.isError) return;
    const timer = setTimeout(() => setSyncMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [syncMessage]);

  // Live 1-second countdown while in sync cooldown
  useEffect(() => {
    if (!cooldownUntil) return;
    setCooldownTick(Date.now());
    const id = setInterval(() => {
      const now = Date.now();
      if (now >= cooldownUntil) {
        setCooldownUntil(null);
        setSyncMessage(null);
      } else {
        setCooldownTick(now);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [cooldownUntil]);

  const isMinimal = focusMode === 'unique_only';

  const effectiveRoute: RouteState = useMemo(() => {
    if (
      isMinimal &&
      (route.page === 'overview' ||
        route.page === 'stages' ||
        route.page === 'stageDetail')
    ) {
      return { page: 'subscribers' };
    }
    return route;
  }, [isMinimal, route]);

  const navigate = (hashRoute: string, stageIdForTransition?: string) => {
    const nextRoute = parseHashRoute(hashRoute);
    const isSame =
      nextRoute.page === effectiveRoute.page &&
      (nextRoute.page !== 'stageDetail' ||
        (effectiveRoute.page === 'stageDetail' &&
          nextRoute.stageId === effectiveRoute.stageId &&
          nextRoute.initialMetric === effectiveRoute.initialMetric));
    if (isSame) return;

    const commitNav = () => {
      window.location.hash = hashRoute;
      setRoute(nextRoute);
      requestAnimationFrame(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      });
    };
    if (stageIdForTransition) {
      flushSync(() => setTransitionStageId(stageIdForTransition));
      runViewTransition(commitNav, () => setTransitionStageId(null));
    } else {
      runViewTransition(commitNav);
    }
  };

  const handleThemeChange = async (next: ThemeMode) => {
    await sendRuntimeMessage({ type: 'SET_SETTINGS', patch: { theme: next } });
    setSnapshot((prev) =>
      prev ? { ...prev, settings: { ...prev.settings, theme: next } } : prev
    );
  };

  const handleLocaleChange = async (next: LocaleSetting) => {
    await sendRuntimeMessage({ type: 'SET_SETTINGS', patch: { locale: next } });
    setSnapshot((prev) =>
      prev ? { ...prev, settings: { ...prev.settings, locale: next } } : prev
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
    setSyncMessage(null);
    setCooldownUntil(null);
    const res = await sendRuntimeMessage({ type: 'TRIGGER_SYNC' });
    setSyncing(false);
    if (!res.ok) {
      if (res.cooldownUntil && res.cooldownUntil > Date.now()) {
        setCooldownUntil(res.cooldownUntil);
      } else {
        setSyncMessage({ text: t(locale, 'syncFailed'), isError: true });
      }
    } else {
      setSyncMessage({
        text: res.noChange ? t(locale, 'syncNoChange') : t(locale, 'syncSuccess'),
      });
      await loadSnapshot();
    }
  };

  const handleFullSync = async () => {
    setFullSyncing(true);
    setSyncMessage(null);
    setCooldownUntil(null);
    const res = await sendRuntimeMessage({ type: 'TRIGGER_FULL_SYNC' });
    setFullSyncing(false);
    if (!res.ok) {
      if (res.cooldownUntil && res.cooldownUntil > Date.now()) {
        setCooldownUntil(res.cooldownUntil);
      } else {
        setSyncMessage({ text: t(locale, 'syncFailed'), isError: true });
      }
    } else {
      setLastFullSyncAt(Date.now());
      setSyncMessage({ text: t(locale, 'syncSuccess') });
      await loadSnapshot();
    }
  };

  const activeAccountKey = snapshot?.activeAccount?.accountKey ?? '';
  const pinnedList = useMemo(() => {
    const all = snapshot?.settings.pinnedSidebarStages ?? [];
    const stageMap = new Map((snapshot?.stages ?? []).map((s) => [s.stageId, s]));
    return all
      .filter((p) => p.accountKey === activeAccountKey && stageMap.has(p.stageId))
      .sort((a, b) => a.order - b.order)
      .map((p) => stageMap.get(p.stageId)!);
  }, [snapshot?.settings.pinnedSidebarStages, snapshot?.stages, activeAccountKey]);

  const pinnedStageIds = useMemo(() => new Set(pinnedList.map((s) => s.stageId)), [pinnedList]);

  const savePinnedForAccount = async (orderedIds: string[]) => {
    if (!activeAccountKey) return;
    const others = (snapshot?.settings.pinnedSidebarStages ?? []).filter(
      (p) => p.accountKey !== activeAccountKey
    );
    const nextForAccount: PinnedSidebarStage[] = orderedIds.slice(0, 8).map((sid, idx) => ({
      accountKey: activeAccountKey,
      stageId: sid,
      order: idx,
    }));
    const merged = [...others, ...nextForAccount];
    const markEverPinned = orderedIds.length > 0 && !snapshot?.settings.hasEverPinnedStage;
    const patch = markEverPinned
      ? { pinnedSidebarStages: merged, hasEverPinnedStage: true }
      : { pinnedSidebarStages: merged };
    await sendRuntimeMessage({ type: 'SET_SETTINGS', patch });
    setSnapshot((prev) =>
      prev ? { ...prev, settings: { ...prev.settings, ...patch } } : prev
    );
  };

  const handleTogglePinStage = (stageId: string) => {
    const cur = pinnedList.map((s) => s.stageId);
    if (cur.includes(stageId)) {
      void savePinnedForAccount(cur.filter((id) => id !== stageId));
    } else {
      void savePinnedForAccount([...cur, stageId]);
    }
  };

  const handleDropStageToSidebar = (stageId: string, insertIndex?: number) => {
    if (!stageId) return;
    const rawCur = pinnedList.map((s) => s.stageId);
    const oldIdx = rawCur.indexOf(stageId);
    const cur = rawCur.filter((id) => id !== stageId);
    if (typeof insertIndex === 'number' && insertIndex >= 0) {
      const adjusted = oldIdx >= 0 && oldIdx < insertIndex ? insertIndex - 1 : insertIndex;
      const clamped = Math.max(0, Math.min(cur.length, adjusted));
      cur.splice(clamped, 0, stageId);
    } else {
      cur.push(stageId);
    }
    runViewTransition(() => {
      void savePinnedForAccount(cur);
    });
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

  // Group adjacent date-range buttons that resolve to the exact same data slice
  const rangeGroups = useMemo(() => {
    const items: Array<{ val: number | 'all'; label: string }> = [
      { val: 7, label: t(locale, 'range7d') },
      { val: 30, label: t(locale, 'range30d') },
      { val: 90, label: t(locale, 'range90d') },
      { val: 'all', label: t(locale, 'rangeAll') },
    ];
    const sourceList =
      route.page === 'stageDetail'
        ? snapshot?.dailyStage.filter((d) => d.stageId === route.stageId) ?? []
        : snapshot?.dailyUser ?? [];

    const sigOf = (val: number | 'all'): string => {
      if (sourceList.length === 0) return String(val);
      const sliced = val === 'all' ? sourceList : sourceList.slice(-val);
      return `${sliced[0]?.date ?? ''}:${sliced[sliced.length - 1]?.date ?? ''}:${sliced.length}`;
    };

    const groups: Array<{ sig: string; items: typeof items }> = [];
    for (const item of items) {
      const sig = sigOf(item.val);
      const last = groups[groups.length - 1];
      if (last && last.sig === sig && sourceList.length > 0) {
        last.items.push(item);
      } else {
        groups.push({ sig, items: [item] });
      }
    }
    return groups;
  }, [locale, route, snapshot]);

  const dismissFullModeTip = useCallback(() => {
    if (!snapshot || snapshot.settings.hasSeenFullModeTip) return;
    void sendRuntimeMessage({ type: 'SET_SETTINGS', patch: { hasSeenFullModeTip: true } });
    setSnapshot((prev) =>
      prev ? { ...prev, settings: { ...prev.settings, hasSeenFullModeTip: true } } : prev
    );
  }, [snapshot]);

  const shouldShowFullModeTip =
    Boolean(snapshot) &&
    isMinimal &&
    !snapshot?.settings.hasSeenFullModeTip &&
    effectiveRoute.page !== 'settings';

  useEffect(() => {
    if (!shouldShowFullModeTip) {
      setFullModeTipPos(null);
      return;
    }
    const updatePos = () => {
      const el = settingsNavBtnRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      setFullModeTipPos({
        top: rect.top + rect.height / 2,
        left: rect.right + 12,
      });
    };
    updatePos();
    const rafId = requestAnimationFrame(updatePos);
    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
    };
  }, [shouldShowFullModeTip, locale, effectiveRoute.page, snapshot?.settings.fontSizePx]);

  const navItems: Array<{
    key: RouteState['page'];
    label: string;
    hash: string;
    icon: React.ReactNode;
  }> = isMinimal
    ? [
        { key: 'subscribers', label: t(locale, 'navSubscribers'), hash: '#/subscribers', icon: <Users size={15} /> },
        { key: 'rights', label: t(locale, 'navRights'), hash: '#/rights', icon: <Award size={15} /> },
        { key: 'archive', label: t(locale, 'navArchive'), hash: '#/archive', icon: <Archive size={15} /> },
        { key: 'settings', label: t(locale, 'navSettings'), hash: '#/settings', icon: <Settings size={15} /> },
      ]
    : [
        { key: 'overview', label: t(locale, 'navOverview'), hash: '#/overview', icon: <BarChart3 size={15} /> },
        { key: 'subscribers', label: t(locale, 'navSubscribers'), hash: '#/subscribers', icon: <Users size={15} /> },
        { key: 'stages', label: t(locale, 'navStages'), hash: '#/stages', icon: <Gamepad2 size={15} /> },
        { key: 'rights', label: t(locale, 'navRights'), hash: '#/rights', icon: <Award size={15} /> },
        { key: 'archive', label: t(locale, 'navArchive'), hash: '#/archive', icon: <Archive size={15} /> },
        { key: 'settings', label: t(locale, 'navSettings'), hash: '#/settings', icon: <Settings size={15} /> },
      ];

  return (
    <div className="mci-shell">
      <aside className="mci-sidebar">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '4px 8px 14px',
            borderBottom: '1px solid var(--border-subtle)',
            marginBottom: 8,
          }}
        >
          <BrandMark size={28} />
          <div>
            <div style={{ fontWeight: 700, fontSize: '1.0385rem' }}>{t(locale, 'appName')}</div>
            <div style={{ fontSize: '0.8462rem', color: 'var(--text-muted)' }}>
              {t(locale, 'appSubtitle')}
            </div>
          </div>
        </div>

        {navItems.map((item) => {
          const isActive =
            effectiveRoute.page === item.key ||
            (item.key === 'stages' && effectiveRoute.page === 'stageDetail');

          if (item.key !== 'settings') {
            return (
              <button
                key={item.key}
                type="button"
                className={`mci-nav-item ${isActive ? 'active' : ''}`}
                onClick={() => navigate(item.hash)}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          }

          return (
            <React.Fragment key={item.key}>
              <button
                ref={settingsNavBtnRef}
                type="button"
                className={`mci-nav-item ${isActive ? 'active' : ''}`}
                onClick={() => {
                  dismissFullModeTip();
                  navigate(item.hash);
                }}
              >
                {item.icon}
                <span>{item.label}</span>
                {updates.notify && updates.version && (
                  <span className="mci-update-dot" role="img"
                    aria-label={t(locale, 'updateAvailable', { version: updates.version })}
                    title={t(locale, 'updateAvailable', { version: updates.version })} />
                )}
              </button>

              {shouldShowFullModeTip &&
                fullModeTipPos &&
                typeof document !== 'undefined' &&
                createPortal(
                  <div
                    style={{
                      position: 'fixed',
                      left: fullModeTipPos.left,
                      top: fullModeTipPos.top,
                      transform: 'translateY(-50%)',
                      zIndex: 9999,
                      viewTransitionName: 'mci-fullmode-tip',
                    }}
                  >
                    <div
                      className="mci-panel mci-popover-anim"
                      role="dialog"
                      aria-label={t(locale, 'fullModeTipTitle')}
                      onClick={() => {
                        dismissFullModeTip();
                        navigate('#/settings');
                      }}
                      style={{
                        position: 'relative',
                        width: 236,
                        padding: '10px 12px',
                        cursor: 'pointer',
                        boxShadow: 'var(--shadow-md)',
                        borderColor: 'var(--accent-border)',
                        background: 'var(--bg-surface)',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          left: -5,
                          top: '50%',
                          marginTop: -4,
                          width: 8,
                          height: 8,
                          transform: 'rotate(45deg)',
                          background: 'var(--bg-surface)',
                          borderLeft: '1px solid var(--accent-border)',
                          borderBottom: '1px solid var(--accent-border)',
                        }}
                      />
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                          marginBottom: 3,
                        }}
                      >
                        <span style={{ fontSize: '0.9231rem', fontWeight: 700, color: 'var(--accent)' }}>
                          {t(locale, 'fullModeTipTitle')}
                        </span>
                        <button
                          type="button"
                          aria-label={t(locale, 'cancel')}
                          onClick={(e) => {
                            e.stopPropagation();
                            dismissFullModeTip();
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--text-muted)',
                            cursor: 'pointer',
                            padding: 2,
                            display: 'inline-flex',
                            lineHeight: 1,
                          }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                      <div style={{ fontSize: '0.8462rem', color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                        {t(locale, 'fullModeTipDesc')}
                      </div>
                    </div>
                  </div>,
                  document.body
                )}
            </React.Fragment>
          );
        })}

        {/* Customizable Sidebar Pinned Stages (#14) */}
        {!isMinimal && activeAccountKey && (
          <>
            <hr className="mci-sidebar-divider" />
            <div
              className={`mci-pin-dropzone ${sidebarDragOver ? 'drag-over' : ''}`}
              onDragOver={(e) => {
                if (e.dataTransfer.types.includes('text/mci-stage-id')) {
                  e.preventDefault();
                  setSidebarDragOver(true);
                  if (e.target === e.currentTarget) {
                    setPinDropIndex(pinnedList.length);
                  }
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setSidebarDragOver(false);
                  setPinDropIndex(null);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                const sid = e.dataTransfer.getData('text/mci-stage-id');
                const targetIdx = pinDropIndex ?? pinnedList.length;
                setSidebarDragOver(false);
                setDraggingPinId(null);
                setPinDropIndex(null);
                if (sid) handleDropStageToSidebar(sid, targetIdx);
              }}
            >
              {pinnedList.length === 0 ? (
                !snapshot?.settings.hasEverPinnedStage ? (
                  <div
                    style={{
                      fontSize: '0.8462rem',
                      color: 'var(--text-muted)',
                      padding: '6px 6px',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                      opacity: 0.78,
                      pointerEvents: 'none',
                    }}
                  >
                    <Pin size={11} style={{ flexShrink: 0 }} />
                    <span>{t(locale, 'pinnedStagesHint')}</span>
                  </div>
                ) : null
              ) : (
                <>
                  {pinnedList.map((st, idx) => {
                    const isStageActive =
                      effectiveRoute.page === 'stageDetail' &&
                      effectiveRoute.stageId === st.stageId;
                    const isDragging = draggingPinId === st.stageId;
                    return (
                      <React.Fragment key={st.stageId}>
                        {sidebarDragOver && pinDropIndex === idx && (
                          <div className="mci-pin-drop-line" />
                        )}
                        <div
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/mci-stage-id', st.stageId);
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggingPinId(st.stageId);
                            setStageDragPreview(e, st.stageName);
                          }}
                          onDragEnd={() => {
                            setSidebarDragOver(false);
                            setDraggingPinId(null);
                            setPinDropIndex(null);
                          }}
                          onDragOver={(e) => {
                            if (e.dataTransfer.types.includes('text/mci-stage-id')) {
                              e.preventDefault();
                              e.stopPropagation();
                              setSidebarDragOver(true);
                              const rect = e.currentTarget.getBoundingClientRect();
                              const after = e.clientY > rect.top + rect.height / 2;
                              setPinDropIndex(after ? idx + 1 : idx);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            const sid = e.dataTransfer.getData('text/mci-stage-id');
                            const rect = e.currentTarget.getBoundingClientRect();
                            const after = e.clientY > rect.top + rect.height / 2;
                            const targetIdx = after ? idx + 1 : idx;
                            setSidebarDragOver(false);
                            setDraggingPinId(null);
                            setPinDropIndex(null);
                            if (sid) {
                              handleDropStageToSidebar(sid, targetIdx);
                            }
                          }}
                          className={`mci-pin-item mci-pin-item-enter ${isStageActive ? 'active' : ''} ${isDragging ? 'dragging' : ''}`}
                          onClick={() => navigate(`#/stages/${encodeURIComponent(st.stageId)}`, st.stageId)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
                            <StageCover coverUrl={st.coverUrl} stageName={st.stageName} width={28} height={18} />
                            <span
                              style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {st.stageName}
                            </span>
                          </div>
                          <button
                            type="button"
                            title={t(locale, 'unpinStage')}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePinStage(st.stageId);
                            }}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              padding: 2,
                              display: 'inline-flex',
                              flexShrink: 0,
                            }}
                          >
                            <X size={11} />
                          </button>
                        </div>
                      </React.Fragment>
                    );
                  })}
                  {sidebarDragOver && pinDropIndex === pinnedList.length && (
                    <div className="mci-pin-drop-line" />
                  )}
                </>
              )}
            </div>
          </>
        )}

        <div
          style={{
            marginTop: 'auto',
            paddingTop: 12,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div
            style={{
              fontSize: '0.8462rem',
              color: 'var(--text-muted)',
              padding: '0 4px',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <ShieldCheck size={12} style={{ flexShrink: 0 }} />
            <span>{t(locale, 'localOnlyFooter')}</span>
          </div>
        </div>
      </aside>

      <main className="mci-main">
        <header
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            minHeight: 44,
            marginBottom: 18,
            paddingBottom: 12,
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {snapshot && snapshot.accounts.length > 0 ? (
              <AccountDropdown
                accounts={snapshot.accounts}
                activeKey={snapshot.activeAccount?.accountKey ?? null}
                locale={locale}
                onChange={(k) => void handleAccountChange(k)}
              />
            ) : (
              <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                {t(locale, 'noAccountTitle')}
              </span>
            )}

            {(effectiveRoute.page === 'overview' || effectiveRoute.page === 'stageDetail') && (
              <div className="mci-segmented">
                {rangeGroups.map((group) => {
                  const isLinked = group.items.length > 1;
                  const groupHasActive = group.items.some((it) => it.val === rangeDays);
                  return (
                    <div
                      key={group.sig + group.items[0].label}
                      className={`mci-seg-group ${isLinked ? 'linked' : ''}`}
                    >
                      {group.items.map((item, idx) => {
                        const isActive = rangeDays === item.val;
                        return (
                          <React.Fragment key={String(item.val)}>
                            {idx > 0 && <span className="mci-seg-connector" />}
                            <button
                              type="button"
                              className={`mci-seg-btn ${
                                isActive
                                  ? 'active'
                                  : isLinked && groupHasActive
                                  ? 'active-sibling'
                                  : ''
                              }`}
                              onClick={() => setRangeDays(item.val)}
                            >
                              {item.label}
                            </button>
                          </React.Fragment>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {cooldownUntil && cooldownUntil > (cooldownTick || Date.now()) ? (
              <span
                className="tnum"
                style={{
                  fontSize: '0.9231rem',
                  color: 'var(--danger)',
                  fontWeight: 600,
                }}
              >
                {t(locale, 'syncCooldownRemaining', {
                  sec: Math.max(1, Math.ceil((cooldownUntil - (cooldownTick || Date.now())) / 1000)),
                })}
              </span>
            ) : (
              syncMessage && (
                <span
                  style={{
                    fontSize: '0.9231rem',
                    color: syncMessage.isError ? 'var(--danger)' : 'var(--accent)',
                    fontWeight: 600,
                  }}
                >
                  {syncMessage.text}
                </span>
              )
            )}
            <CustomSelect
              compact
              align="right"
              prefixIcon={<Globe size={13} />}
              value={localeSetting}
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
              onChange={(v) => void handleLocaleChange(v as LocaleSetting)}
            />
            <ThemeToggle mode={themeMode} onChange={handleThemeChange} locale={locale} />
            <SyncSplitButton
              locale={locale}
              minimalMode={isMinimal}
              syncing={syncing || fullSyncing}
              stageCount={snapshot?.stages.length ?? 0}
              onSyncBasic={() => void handleSync()}
              onSyncFull={() => void handleFullSync()}
              lastSyncAt={snapshot?.activeAccount?.updatedAt}
              lastFullSyncAt={lastFullSyncAt}
            />
          </div>
        </header>

        {snapshot && snapshot.healthLogs.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <HealthBanner
              logs={snapshot.healthLogs}
              locale={locale}
              onViewDetails={() => navigate('#/archive')}
            />
          </div>
        )}

        <div style={{ viewTransitionName: 'mci-page-content' }}>
          {!snapshot ? (
            <div className="mci-panel" style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>
              ...
            </div>
          ) : effectiveRoute.page === 'overview' ? (
            <OverviewPage
              snapshot={snapshot}
              rangeDays={rangeDays}
              theme={resolvedTheme}
              locale={locale}
              onNavigate={(r, sid) => navigate(r, sid)}
              onRefresh={() => loadSnapshot(snapshot.activeAccount?.accountKey)}
              onAddAnchor={handleAddAnchor}
              onDeleteAnchor={handleDeleteAnchor}
            />
          ) : effectiveRoute.page === 'subscribers' ? (
            <SubscribersPage
              snapshot={snapshot}
              theme={resolvedTheme}
              locale={locale}
              onAddAnchor={handleAddAnchor}
              onDeleteAnchor={handleDeleteAnchor}
              onRefresh={() => loadSnapshot(snapshot.activeAccount?.accountKey)}
            />
          ) : effectiveRoute.page === 'stages' ? (
            <StagesPage
              snapshot={snapshot}
              locale={locale}
              transitionStageId={transitionStageId}
              pinnedStageIds={pinnedStageIds}
              onTogglePinStage={handleTogglePinStage}
              onSelectStage={(id, metric) =>
                navigate(
                  metric
                    ? `#/stages/${encodeURIComponent(id)}?metric=${encodeURIComponent(metric)}`
                    : `#/stages/${encodeURIComponent(id)}`,
                  id
                )
              }
            />
          ) : effectiveRoute.page === 'stageDetail' ? (
            <StageDetailPage
              snapshot={snapshot}
              stageId={effectiveRoute.stageId}
              initialMetric={effectiveRoute.initialMetric}
              rangeDays={rangeDays}
              theme={resolvedTheme}
              locale={locale}
              isPinned={pinnedStageIds.has(effectiveRoute.stageId)}
              onTogglePin={() => handleTogglePinStage(effectiveRoute.stageId)}
              onBack={() => navigate('#/stages', effectiveRoute.stageId)}
              onRefresh={() => loadSnapshot(snapshot.activeAccount?.accountKey)}
            />
          ) : effectiveRoute.page === 'rights' ? (
            <RightsPage snapshot={snapshot} theme={resolvedTheme} locale={locale} />
          ) : effectiveRoute.page === 'archive' ? (
            <ArchivePage
              snapshot={snapshot}
              locale={locale}
              onRefresh={() => loadSnapshot(snapshot.activeAccount?.accountKey)}
            />
          ) : (
            <SettingsPage
              updates={updates}
              snapshot={snapshot}
              locale={locale}
              onRefresh={() => loadSnapshot(snapshot.activeAccount?.accountKey)}
            />
          )}
        </div>
      </main>
    </div>
  );
};
