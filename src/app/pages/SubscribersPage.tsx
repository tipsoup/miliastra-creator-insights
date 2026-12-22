import React, { useMemo, useState } from 'react';
import { Calculator, ChevronDown } from 'lucide-react';
import { buildStepVerificationRows, solvePlusOneProbe } from '../../core/subscriberSolver';
import type { DashboardSnapshot } from '../../core/types';
import { sendRuntimeMessage } from '../../extension/protocol';
import { t, type ResolvedLocale } from '../../i18n';
import { DeltaValue } from '../../ui/components/DeltaValue';
import { InteractiveTrendChart } from '../../ui/components/InteractiveTrendChart';
import { SubscriberHelpTrigger } from '../../ui/components/SubscriberHelpTrigger';
import { TrustBadge } from '../../ui/components/TrustBadge';

interface SubscribersPageProps {
  snapshot: DashboardSnapshot;
  theme: 'light' | 'dark';
  locale: ResolvedLocale;
  onAddAnchor: (
    date: string,
    absoluteCount: number,
    note?: string,
    source?: 'manual' | 'probe'
  ) => Promise<void>;
  onDeleteAnchor: (anchorId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export const SubscribersPage: React.FC<SubscribersPageProps> = ({
  snapshot,
  theme,
  locale,
  onAddAnchor,
  onDeleteAnchor,
  onRefresh,
}) => {
  const trustLabelMap: Record<string, string> = {
    exact: t(locale, 'trustExact'),
    high: t(locale, 'trustHigh'),
    ambiguous: t(locale, 'trustAmbiguous'),
    untrusted: t(locale, 'trustUntrusted'),
  };
  const stitched = snapshot.stitchedSubscribers;
  const latestWindow =
    snapshot.subscriberWindows[snapshot.subscriberWindows.length - 1] ?? null;

  const [probeRatio, setProbeRatio] = useState<string>('');

  const showDeltaBars = snapshot.settings.showDailyDeltaBars ?? false;
  const showVersionBands = snapshot.settings.showVersionBands ?? false;

  const toggleSetting = async (patch: Partial<DashboardSnapshot['settings']>) => {
    await sendRuntimeMessage({ type: 'SET_SETTINGS', patch });
    await onRefresh();
  };

  const probeResult = useMemo(() => {
    if (!probeRatio.trim()) return null;
    return solvePlusOneProbe(Number(probeRatio.trim().replace(',', '.')));
  }, [probeRatio]);

  const verificationRows = useMemo(() => {
    if (!latestWindow) return [];
    const firstValid = stitched?.points.find((p) => p.isValid);
    const baseOffset =
      firstValid && firstValid.absoluteCount !== null && firstValid.relativeValue !== null
        ? firstValid.absoluteCount - firstValid.relativeValue
        : null;
    return buildStepVerificationRows(latestWindow.solverResult, baseOffset);
  }, [latestWindow, stitched]);

  const validPts = useMemo(
    () => (stitched?.points ?? []).filter((p) => p.isValid),
    [stitched]
  );
  const dates = useMemo(() => validPts.map((p) => p.date), [validPts]);
  const totals = useMemo(
    () => validPts.map((p) => (stitched?.hasAnchor ? p.absoluteCount : p.relativeValue)),
    [validPts, stitched]
  );
  const deltas = useMemo(() => validPts.map((p) => p.dailyDelta), [validPts]);

  const anchorSummary = !stitched?.hasAnchor
    ? t(locale, 'subscriberUnanchoredNote')
    : stitched.anchorUsed?.source === 'auto_zero'
    ? t(locale, 'subscriberAutoZeroNote')
    : t(locale, 'subscriberAnchoredNote', {
        date: stitched.anchorUsed?.date ?? '',
        count: stitched.anchorUsed?.absoluteCount ?? 0,
      });

  const displayCount =
    stitched?.latestAbsoluteCount !== null && stitched?.latestAbsoluteCount !== undefined
      ? `${stitched.latestAbsoluteCount}`
      : stitched?.total30DaySpan !== null && stitched?.total30DaySpan !== undefined
      ? `+${stitched.total30DaySpan}`
      : '-';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <section className="mci-panel" style={{ padding: 18 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: '1.2308rem', fontWeight: 700 }}>
                {t(locale, 'subscriberTitle')}
              </h2>
              {stitched && <TrustBadge level={stitched.overallTrust} locale={locale} />}
            </div>
            <div style={{ fontSize: '0.9231rem', color: 'var(--text-secondary)', marginTop: 4 }}>
              {anchorSummary}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 4 }}>
              <span className="tnum mci-selectable" style={{ fontSize: '2.1538rem', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.05 }}>
                {displayCount}
              </span>
              <SubscriberHelpTrigger
                locale={locale}
                stitched={stitched}
                anchors={snapshot.anchors}
                onAddAnchor={onAddAnchor}
                onDeleteAnchor={onDeleteAnchor}
                size={16}
              />
            </div>
            <div style={{ marginTop: 3 }}>
              <DeltaValue
                delta={stitched?.latestDelta}
                prefix={t(locale, 'subscriberDailyDelta')}
                fontSize={12}
              />
            </div>
          </div>
        </div>

        <InteractiveTrendChart
          title={t(locale, 'subscriberTitle')}
          seriesName={
            stitched?.hasAnchor
              ? t(locale, 'subscriberTitle')
              : t(locale, 'subscriberSpanPrefix')
          }
          dates={dates}
          values={totals}
          deltas={deltas}
          theme={theme}
          locale={locale}
          height={300}
          yMinInterval={1}
          yScale
          showDeltaBars={showDeltaBars}
          onToggleDeltaBars={(v) => void toggleSetting({ showDailyDeltaBars: v })}
          showVersionBands={showVersionBands}
          onToggleVersionBands={(v) => void toggleSetting({ showVersionBands: v })}
        />
      </section>

      {latestWindow && (
        <details className="mci-panel" style={{ padding: '12px 16px' }}>
          <summary
            style={{
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '1rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              listStyle: 'none',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ChevronDown size={15} />
              {t(locale, 'subSolverMathTitle')}
            </span>
            <span className="tnum" style={{ fontSize: '0.9231rem', color: 'var(--text-muted)' }}>
              {trustLabelMap[latestWindow.solverResult.trustLevel]} · Δ=
              {latestWindow.solverResult.spanDelta ?? '-'}
            </span>
          </summary>

          <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14, fontSize: '0.9615rem' }}>
            <div className="mci-selectable" style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>
              {latestWindow.solverResult.quantizationScale != null && (
                <p style={{ marginTop: 0 }}>
                  {t(locale, 'subSolverExplainBody', {
                    scale: latestWindow.solverResult.quantizationScale,
                    delta: latestWindow.solverResult.spanDelta ?? '-',
                    err: latestWindow.solverResult.maxError.toExponential(2),
                  })}
                </p>
              )}
              {latestWindow.solverResult.quantizationScale == null && t(locale, 'subscriberHelpHoverBody')}
            </div>

            {verificationRows.length > 0 && (
              <div style={{ overflowX: 'auto' }}>
                <table className="mci-table">
                  <thead>
                    <tr>
                      <th>{t(locale, 'subTableStep')}</th>
                      <th>{t(locale, 'subTableRange')}</th>
                      <th>{t(locale, 'subTableRelInc')}</th>
                      <th>{t(locale, 'subTableAbsEst')}</th>
                      <th>{t(locale, 'subTableObsQuant')}</th>
                      <th>{t(locale, 'subTableTheoQuant')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {verificationRows.map((row) => (
                      <tr key={row.levelIndex}>
                        <td className="tnum mci-selectable">#{row.levelIndex}</td>
                        <td className="tnum mci-selectable">{row.datesLabel}</td>
                        <td className="tnum mci-selectable">+{row.reconstructedRelative}</td>
                        <td className="tnum mci-selectable" style={{ fontWeight: 600 }}>
                          {row.reconstructedAbsolute ?? '-'}
                        </td>
                        <td className="tnum mci-selectable">{row.observedQuantized ?? '-'}</td>
                        <td className="tnum mci-selectable">{row.theoreticalQuantized ?? '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div
              style={{
                padding: 10,
                borderRadius: 6,
                background: 'var(--bg-subtle)',
                fontSize: '0.9231rem',
              }}
            >
              <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
                <Calculator size={13} /> {t(locale, 'subProbeTitle')}
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="mci-input tnum"
                  style={{ width: 170 }}
                  placeholder={t(locale, 'subProbePlaceholder')}
                  value={probeRatio}
                  onChange={(e) => setProbeRatio(e.target.value)}
                />
                <span style={{ color: 'var(--text-muted)', fontSize: '0.8846rem' }}>
                  {t(locale, 'subProbeFormula')}
                </span>
              </div>
              {probeResult && (
                <div className="mci-selectable" style={{ marginTop: 6, color: probeResult.ok ? 'var(--text-primary)' : 'var(--danger)' }}>
                  {probeResult.ok
                    ? t(locale, 'subProbeResult', {
                        span: probeResult.estimatedTotalOrSpan.toFixed(2),
                        count: probeResult.roundedInteger,
                        diff: probeResult.residual.toFixed(3),
                      })
                    : t(locale, 'subProbeInvalid')}
                </div>
              )}
            </div>
          </div>
        </details>
      )}

      <section className="mci-panel" style={{ padding: 16 }}>
        <h3 style={{ margin: '0 0 10px', fontSize: '1.0769rem', fontWeight: 700 }}>
          {t(locale, 'subDailyTableTitle', { days: stitched?.points.length ?? 0 })}
        </h3>
        <div style={{ overflowX: 'auto', maxHeight: 360 }}>
          <table className="mci-table">
            <thead>
              <tr>
                <th>{t(locale, 'subDailyDate')}</th>
                <th>{t(locale, 'subscriberTitle')}</th>
                <th>{t(locale, 'subDailyRel')}</th>
                <th>{t(locale, 'subDailyDelta')}</th>
                <th>{t(locale, 'subDailyTrust')}</th>
              </tr>
            </thead>
            <tbody>
              {[...(stitched?.points ?? [])].reverse().map((pt) => (
                <tr key={pt.date}>
                  <td className="tnum mci-selectable">{pt.date}</td>
                  <td className="tnum mci-selectable" style={{ fontWeight: 600 }}>
                    {pt.absoluteCount !== null ? pt.absoluteCount : '-'}
                  </td>
                  <td className="tnum mci-selectable">
                    {pt.relativeValue !== null ? `+${pt.relativeValue}` : '-'}
                  </td>
                  <td>
                    <DeltaValue delta={pt.dailyDelta} fontSize={12} />
                  </td>
                  <td>
                    {pt.isValid ? (
                      <TrustBadge level={pt.trustLevel} locale={locale} />
                    ) : (
                      <span className="mci-pill-badge mci-pill-info">{t(locale, 'subDailyNoData')}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
