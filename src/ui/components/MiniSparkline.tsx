import React, { useEffect, useId, useMemo, useRef, useState } from 'react';

export interface MiniSparklinePoint {
  date: string;
  label: string;
  value: number | null;
  delta: number | null;
}

interface MiniSparklineProps {
  points: MiniSparklinePoint[];
  theme: 'light' | 'dark';
  height?: number;
  valuePrefix: string;
  deltaPrefix: string;
  hasAbsolute: boolean;
}

function buildSmoothPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  if (pts.length === 2) {
    return `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)} L ${pts[1].x.toFixed(2)} ${pts[1].y.toFixed(2)}`;
  }

  // Catmull-Rom to cubic Bezier with gentle tension for clean, overshoot-free curves
  const tension = 0.28;
  let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];

    const cp1x = p1.x + ((p2.x - p0.x) * tension) / 2;
    const cp1y = p1.y + ((p2.y - p0.y) * tension) / 2;
    const cp2x = p2.x - ((p3.x - p1.x) * tension) / 2;
    const cp2y = p2.y - ((p3.y - p1.y) * tension) / 2;

    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export const MiniSparkline: React.FC<MiniSparklineProps> = ({
  points,
  theme,
  height = 82,
  valuePrefix,
  deltaPrefix,
  hasAbsolute,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(390);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const gradId = useId().replace(/:/g, '');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const next = Math.round(el.clientWidth);
      if (next > 0) setWidth(next);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(updateWidth);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const padLeft = 8;
  const padRight = 8;
  const padTop = 8;
  const padBottom = 18;
  const plotW = Math.max(40, width - padLeft - padRight);
  const plotH = Math.max(24, height - padTop - padBottom);

  const validCoords = useMemo(() => {
    const validVals = points
      .map((p) => p.value)
      .filter((v): v is number => v !== null && Number.isFinite(v));

    if (validVals.length === 0) return [];

    const rawMin = Math.min(...validVals);
    const rawMax = Math.max(...validVals);
    const span = rawMax - rawMin;
    const minY = span < 1e-6 ? rawMin - 1 : rawMin - span * 0.08;
    const maxY = span < 1e-6 ? rawMax + 1 : rawMax + span * 0.08;
    const yRange = Math.max(1e-6, maxY - minY);

    const n = points.length;
    const coords: Array<{ x: number; y: number; point: MiniSparklinePoint; idx: number }> = [];
    for (let i = 0; i < n; i += 1) {
      const pt = points[i];
      if (pt.value === null || !Number.isFinite(pt.value)) continue;
      const x = n <= 1 ? padLeft + plotW / 2 : padLeft + (i / (n - 1)) * plotW;
      const y = padTop + plotH - ((pt.value - minY) / yRange) * plotH;
      coords.push({ x, y, point: pt, idx: i });
    }
    return coords;
  }, [points, plotW, plotH, padLeft, padTop]);

  const { linePath, areaPath } = useMemo(() => {
    if (validCoords.length === 0) return { linePath: '', areaPath: '' };
    const lp = buildSmoothPath(validCoords);
    const first = validCoords[0];
    const last = validCoords[validCoords.length - 1];
    const baseY = padTop + plotH;
    const ap =
      validCoords.length >= 2
        ? `${lp} L ${last.x.toFixed(2)} ${baseY.toFixed(2)} L ${first.x.toFixed(2)} ${baseY.toFixed(2)} Z`
        : '';
    return { linePath: lp, areaPath: ap };
  }, [validCoords, padTop, plotH]);

  const xAxisLabels = useMemo(() => {
    if (points.length === 0) return [];
    const maxLabels = Math.min(6, points.length);
    const step = points.length <= maxLabels ? 1 : Math.ceil((points.length - 1) / (maxLabels - 1));
    const indices: number[] = [];
    for (let i = 0; i < points.length; i += step) {
      indices.push(i);
    }
    if (indices[indices.length - 1] !== points.length - 1 && points.length - 1 - indices[indices.length - 1] >= 2) {
      indices.push(points.length - 1);
    }
    return indices.map((i) => {
      const x = points.length <= 1 ? padLeft + plotW / 2 : padLeft + (i / (points.length - 1)) * plotW;
      const anchor: 'start' | 'middle' | 'end' =
        i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle';
      return { i, x, text: points[i].label, anchor };
    });
  }, [points, padLeft, plotW]);

  const strokeColor = theme === 'dark' ? '#4eb2ff' : '#38a1f3';
  const labelColor = theme === 'dark' ? '#a1a1aa' : '#71717a';
  const crosshairColor = theme === 'dark' ? 'rgba(255,255,255,0.22)' : 'rgba(24,24,27,0.2)';

  const hovered = hoverIdx !== null ? validCoords.find((c) => c.idx === hoverIdx) ?? null : null;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (validCoords.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    let best = validCoords[0];
    let bestDist = Math.abs(relX - best.x);
    for (let i = 1; i < validCoords.length; i += 1) {
      const dist = Math.abs(relX - validCoords[i].x);
      if (dist < bestDist) {
        best = validCoords[i];
        bestDist = dist;
      }
    }
    setHoverIdx(best.idx);
  };

  return (
    <div
      ref={containerRef}
      style={{ position: 'relative', width: '100%', height, userSelect: 'none' }}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={{ display: 'block', overflow: 'visible' }}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHoverIdx(null)}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity={0.26} />
            <stop offset="100%" stopColor={strokeColor} stopOpacity={0.01} />
          </linearGradient>
        </defs>

        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        {linePath && (
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {validCoords.length <= 2 &&
          validCoords.map((c) => (
            <circle key={c.idx} cx={c.x} cy={c.y} r={2.8} fill={strokeColor} />
          ))}

        {hovered && (
          <>
            <line
              x1={hovered.x}
              y1={padTop}
              x2={hovered.x}
              y2={padTop + plotH}
              stroke={crosshairColor}
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <circle
              cx={hovered.x}
              cy={hovered.y}
              r={3.5}
              fill="var(--bg-surface)"
              stroke={strokeColor}
              strokeWidth={2}
            />
          </>
        )}

        {xAxisLabels.map((lbl) => (
          <text
            key={lbl.i}
            x={lbl.x}
            y={height - 3}
            textAnchor={lbl.anchor}
            fill={labelColor}
            fontSize={10}
            className="tnum"
          >
            {lbl.text}
          </text>
        ))}
      </svg>

      {hovered && (
        <div
          style={{
            position: 'absolute',
            top: 2,
            left: Math.max(4, Math.min(width - 148, hovered.x - 68)),
            pointerEvents: 'none',
            zIndex: 10,
            padding: '5px 8px',
            borderRadius: 6,
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-strong)',
            boxShadow: 'var(--shadow-sm)',
            fontSize: 11,
            lineHeight: 1.4,
            color: 'var(--text-primary)',
            whiteSpace: 'nowrap',
          }}
        >
          <div className="tnum" style={{ color: 'var(--text-muted)', fontSize: 10 }}>
            {hovered.point.date}
          </div>
          <div className="tnum">
            {valuePrefix}:{' '}
            <strong>
              {hasAbsolute ? hovered.point.value : `+${hovered.point.value ?? 0}`}
            </strong>
          </div>
          {hovered.point.delta !== null && (
            <div className="tnum" style={{ color: 'var(--text-secondary)' }}>
              {deltaPrefix}: {hovered.point.delta >= 0 ? `+${hovered.point.delta}` : hovered.point.delta}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
