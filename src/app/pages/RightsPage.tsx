import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Lock, Sparkles } from 'lucide-react';
import { sanitizeAssetUrl } from '../../core/assetUrl';
import type { DashboardSnapshot } from '../../core/types';
import { t, type ResolvedLocale } from '../../i18n';
import { getTierPalette, TierCrestIcon } from '../../ui/components/TierCrestIcon';

interface RightsPageProps {
  snapshot: DashboardSnapshot;
  theme: 'light' | 'dark';
  locale: ResolvedLocale;
}

const PrivilegeIconBadge: React.FC<{
  iconUrl?: string;
  level: number;
  theme: 'light' | 'dark';
}> = ({ iconUrl, level, theme }) => {
  const safeIconUrl = sanitizeAssetUrl(iconUrl);
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => {
    setImgFailed(false);
  }, [safeIconUrl]);
  const pal = getTierPalette(level, theme);

  return (
    <div
      style={{
        width: 30,
        height: 30,
        borderRadius: 7,
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-subtle)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        overflow: 'hidden',
      }}
    >
      {safeIconUrl && !imgFailed ? (
        <img
          src={safeIconUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          style={{ width: 18, height: 18, objectFit: 'contain' }}
        />
      ) : (
        <Sparkles size={14} color={pal.color} />
      )}
    </div>
  );
};

export const RightsPage: React.FC<RightsPageProps> = ({ snapshot, theme, locale }) => {
  const levelData = snapshot.creatorLevel;

  if (!levelData) {
    return (
      <div className="mci-panel" style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)' }}>
        <Award size={28} style={{ marginBottom: 8, opacity: 0.6 }} />
        <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>
          {t(locale, 'rightsTitle')}
        </div>
        <div style={{ fontSize: '0.9615rem' }}>{t(locale, 'rightsEmptyHint')}</div>
      </div>
    );
  }

  const pct =
    levelData.nextExp > 0
      ? Math.min(100, Math.round((levelData.exp / levelData.nextExp) * 100))
      : 100;
  const curPal = getTierPalette(levelData.level, theme);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Compact Current Tier Banner */}
      <section
        className="mci-panel"
        style={{
          padding: '13px 18px',
          borderColor: curPal.border,
          background: `linear-gradient(135deg, ${curPal.soft}, var(--bg-surface) 62%)`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <TierCrestIcon level={levelData.level} size={42} theme={theme} />
            <div>
              <div style={{ fontSize: '0.8846rem', color: 'var(--text-muted)', marginBottom: 2 }}>
                {t(locale, 'rightsCurrentLevel')}
              </div>
              <div style={{ fontSize: '1.5385rem', fontWeight: 800, color: curPal.color, lineHeight: 1.15 }}>
                Lv.{levelData.level} {levelData.levelName}
              </div>
            </div>
          </div>

          <div style={{ minWidth: 210 }}>
            <div className="tnum" style={{ fontSize: '0.8846rem', color: 'var(--text-secondary)', marginBottom: 5 }}>
              EXP: {levelData.exp} / {levelData.nextExp}
            </div>
            <div
              style={{
                height: 7,
                borderRadius: 999,
                background: 'var(--bg-subtle)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${pct}%`,
                  height: '100%',
                  background: curPal.color,
                  borderRadius: 999,
                  transition: 'width 0.3s ease',
                }}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Unlocked Privileges: restrained neutral cards + clean 3-col grid */}
      <section className="mci-panel" style={{ padding: '14px 16px' }}>
        <h3 style={{ margin: '0 0 10px', fontSize: '1.0769rem', fontWeight: 700 }}>
          {t(locale, 'rightsPrivileges')} ({levelData.privileges.length})
        </h3>
        {levelData.privileges.length === 0 ? (
          <div style={{ fontSize: '0.9615rem', color: 'var(--text-muted)' }}>-</div>
        ) : (
          <div className="mci-priv-grid" style={{ gap: 8 }}>
            {levelData.privileges.map((priv, idx) => {
              const tierLv = priv.unlockLevel ?? 1;
              const pal = getTierPalette(tierLv, theme);
              return (
                <div
                  key={`${priv.name}-${idx}`}
                  className="mci-panel"
                  style={{
                    minHeight: 50,
                    height: '100%',
                    padding: '8px 10px',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                    opacity: priv.unlocked ? 1 : 0.62,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 9,
                  }}
                >
                  <PrivilegeIconBadge iconUrl={priv.iconUrl} level={tierLv} theme={theme} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span
                        style={{
                          fontWeight: 600,
                          fontSize: '0.9615rem',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                        title={priv.name}
                      >
                        {priv.name}
                      </span>
                      {priv.unlocked ? (
                        <CheckCircle2 size={13} color="var(--success)" style={{ flexShrink: 0 }} />
                      ) : (
                        <Lock size={13} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                      <span
                        className="tnum"
                        style={{
                          fontSize: '0.8077rem',
                          fontWeight: 600,
                          color: pal.badgeText,
                        }}
                      >
                        Lv.{tierLv}
                      </span>
                      {priv.countText && (
                        <span className="tnum" style={{ fontSize: '0.8462rem', fontWeight: 600, color: 'var(--accent)' }}>
                          {priv.countText}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* All Tiers Matrix: compact single-row-friendly cards so RightsPage fits in 1 viewport */}
      {levelData.tiers.length > 0 && (
        <section className="mci-panel" style={{ padding: '14px 16px' }}>
          <h3 style={{ margin: '0 0 10px', fontSize: '1.0769rem', fontWeight: 700 }}>
            {t(locale, 'rightsAllTiers')}
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
            {levelData.tiers.map((tier) => {
              const isCurrent = tier.level === levelData.level;
              const pal = getTierPalette(tier.level, theme);
              return (
                <div
                  key={tier.level}
                  className="mci-panel"
                  style={{
                    padding: '7px 12px',
                    borderColor: isCurrent ? pal.color : pal.border,
                    borderLeft: `3px solid ${pal.color}`,
                    background: isCurrent ? pal.soft : 'var(--bg-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 120 }}>
                    <TierCrestIcon level={tier.level} size={20} theme={theme} />
                    <span style={{ fontWeight: 700, fontSize: '0.9615rem', color: pal.badgeText }}>
                      Lv.{tier.level} {tier.name}
                    </span>
                    {isCurrent && (
                      <span className="mci-pill-badge mci-pill-exact" style={{ fontSize: '0.7692rem' }}>
                        {t(locale, 'rightsCurrentLevel')}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, flex: 1, justifyContent: 'flex-end' }}>
                    {tier.privileges.map((p, i) => (
                      <span
                        key={i}
                        className="mci-pill-badge"
                        style={{
                          background: pal.soft,
                          color: pal.badgeText,
                          border: `1px solid ${pal.border}`,
                          fontSize: '0.8077rem',
                          padding: '1px 7px',
                        }}
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
