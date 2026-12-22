import React, { useEffect, useRef } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  TooltipComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsCoreOption } from 'echarts/core';
import { whenViewTransitionReadyForChart } from '../viewTransition';

echarts.use([
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkPointComponent,
  MarkAreaComponent,
  CanvasRenderer,
]);

interface EChartProps {
  option: EChartsCoreOption;
  height?: number | string;
  theme?: 'light' | 'dark';
  className?: string;
  notMerge?: boolean;
  replaceMerge?: string[];
  onHoverIndex?: (index: number | null) => void;
  onClickIndex?: (index: number) => void;
  onClickBlank?: () => void;
  onBrushPreview?: (range: [number, number] | null) => void;
  onBrushRange?: (startIdx: number, endIdx: number) => void;
}

export const EChart: React.FC<EChartProps> = ({
  option,
  height = 240,
  theme = 'light',
  className,
  notMerge = false,
  replaceMerge = ['series', 'yAxis', 'legend'],
  onHoverIndex,
  onClickIndex,
  onClickBlank,
  onBrushPreview,
  onBrushRange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const hasRenderedRef = useRef(false);

  const hoverCbRef = useRef(onHoverIndex);
  const clickCbRef = useRef(onClickIndex);
  const blankCbRef = useRef(onClickBlank);
  const previewCbRef = useRef(onBrushPreview);
  const brushCbRef = useRef(onBrushRange);
  hoverCbRef.current = onHoverIndex;
  clickCbRef.current = onClickIndex;
  blankCbRef.current = onClickBlank;
  previewCbRef.current = onBrushPreview;
  brushCbRef.current = onBrushRange;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const instance = echarts.init(el, undefined, { renderer: 'canvas' });
    chartRef.current = instance;

    let dragStartIdx: number | null = null;
    let lastDragIdx: number | null = null;
    let isDragging = false;
    let lastDragEndAt = 0;
    let rafId: number | null = null;
    let pendingRange: [number, number] | null = null;

    const pixelToCategoryIdx = (offsetX: number, offsetY: number): number | null => {
      if (!instance.containPixel('grid', [offsetX, offsetY])) return null;
      const converted = instance.convertFromPixel({ seriesIndex: 0 }, [offsetX, offsetY]);
      if (!Array.isArray(converted) || !Number.isFinite(converted[0])) return null;
      return Math.max(0, Math.round(converted[0]));
    };

    const schedulePreview = (lo: number, hi: number) => {
      pendingRange = [lo, hi];
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (pendingRange) {
          previewCbRef.current?.(pendingRange);
        }
      });
    };

    const finishDrag = (endIdx: number | null, hadTarget: boolean) => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      pendingRange = null;

      if (dragStartIdx !== null && isDragging) {
        const finalIdx = endIdx ?? lastDragIdx;
        if (finalIdx !== null && finalIdx !== dragStartIdx) {
          const lo = Math.min(dragStartIdx, finalIdx);
          const hi = Math.max(dragStartIdx, finalIdx);
          brushCbRef.current?.(lo, hi);
        }
        lastDragEndAt = Date.now();
        previewCbRef.current?.(null);
      } else if (!hadTarget && !isDragging && dragStartIdx === null) {
        blankCbRef.current?.();
      } else if (dragStartIdx !== null && !isDragging && !hadTarget) {
        // Clicked blank grid area inside a valid index without dragging: handled by click or blank
      }

      dragStartIdx = null;
      lastDragIdx = null;
      isDragging = false;
    };

    const zr = instance.getZr();

    zr.on('mousedown', (ev: { offsetX: number; offsetY: number }) => {
      const idx = pixelToCategoryIdx(ev.offsetX, ev.offsetY);
      if (idx !== null) {
        dragStartIdx = idx;
        lastDragIdx = idx;
        isDragging = false;
      } else {
        dragStartIdx = null;
        lastDragIdx = null;
        isDragging = false;
      }
    });

    zr.on('mousemove', (ev: { offsetX: number; offsetY: number }) => {
      if (dragStartIdx === null) return;
      const curIdx = pixelToCategoryIdx(ev.offsetX, ev.offsetY);
      if (curIdx !== null) {
        lastDragIdx = curIdx;
        if (curIdx !== dragStartIdx) {
          isDragging = true;
          const lo = Math.min(dragStartIdx, curIdx);
          const hi = Math.max(dragStartIdx, curIdx);
          schedulePreview(lo, hi);
        }
      }
    });

    zr.on('mouseup', (ev: { offsetX: number; offsetY: number; target?: unknown }) => {
      const endIdx = pixelToCategoryIdx(ev.offsetX, ev.offsetY);
      finishDrag(endIdx, Boolean(ev.target));
    });

    const onWindowMouseUp = () => {
      if (dragStartIdx !== null) {
        finishDrag(lastDragIdx, true);
      }
    };
    window.addEventListener('mouseup', onWindowMouseUp);

    instance.on('updateAxisPointer', (event: unknown) => {
      if (!hoverCbRef.current) return;
      const ev = event as { axesInfo?: Array<{ value?: number }> };
      const idx = ev?.axesInfo?.[0]?.value;
      if (typeof idx === 'number') {
        hoverCbRef.current(idx);
      }
    });

    instance.on('globalout', () => {
      hoverCbRef.current?.(null);
    });

    instance.on('click', (params: unknown) => {
      if (Date.now() - lastDragEndAt < 120) return;
      if (!clickCbRef.current) return;
      const p = params as { dataIndex?: number };
      if (typeof p?.dataIndex === 'number') {
        clickCbRef.current(p.dataIndex);
      }
    });

    const ro = new ResizeObserver(() => {
      instance.resize();
    });
    ro.observe(el);

    // Allow free page scrolling over chart unless Alt is held for zoom
    const onWheelCapture = (ev: WheelEvent) => {
      if (!ev.altKey) {
        ev.stopPropagation();
      }
    };
    el.addEventListener('wheel', onWheelCapture, { capture: true, passive: true });

    return () => {
      el.removeEventListener('wheel', onWheelCapture, { capture: true });
      window.removeEventListener('mouseup', onWindowMouseUp);
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
      instance.dispose();
      chartRef.current = null;
      hasRenderedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const instance = chartRef.current;
    if (!instance) return;
    let cancelled = false;

    const applyOption = () => {
      if (cancelled || chartRef.current !== instance) return;
      hasRenderedRef.current = true;
      instance.setOption(
        {
          animationDuration: 420,
          animationDurationUpdate: 300,
          animationEasing: 'cubicOut',
          animationEasingUpdate: 'cubicOut',
          ...option,
        },
        notMerge
          ? { notMerge: true, lazyUpdate: false }
          : { notMerge: false, replaceMerge, lazyUpdate: false }
      );
    };

    if (!hasRenderedRef.current) {
      void whenViewTransitionReadyForChart(95).then(() => {
        if (!cancelled) {
          requestAnimationFrame(applyOption);
        }
      });
    } else {
      applyOption();
    }

    return () => {
      cancelled = true;
    };
  }, [option, theme, notMerge, replaceMerge]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ width: '100%', height: typeof height === 'number' ? `${height}px` : height }}
    />
  );
};

export function createAreaGradient(rgbTuple: string, topOpacity = 0.28, bottomOpacity = 0) {
  return new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: `rgba(${rgbTuple}, ${topOpacity})` },
    { offset: 1, color: `rgba(${rgbTuple}, ${bottomOpacity})` },
  ]);
}

export function getChartPalette(theme: 'light' | 'dark') {
  const isDark = theme === 'dark';
  return {
    text: isDark ? '#a1a1aa' : '#71717a',
    grid: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(24,24,27,0.07)',
    tooltipBg: isDark ? 'rgba(17,19,22,0.98)' : 'rgba(255,255,255,0.98)',
    tooltipBorder: isDark ? 'rgba(255,255,255,0.14)' : 'rgba(24,24,27,0.14)',
    tooltipText: isDark ? '#f4f4f5' : '#18181b',
    accent: isDark ? '#4eb2ff' : '#38a1f3',
    accentRgb: isDark ? '78, 178, 255' : '56, 161, 243',
    barPos: isDark ? '#4eb2ff' : '#38a1f3',
    barNeg: isDark ? '#d96b85' : '#c84b6b',
    seriesPalette: [
      '#38a1f3',
      '#5b5ce6',
      '#18a058',
      '#d97706',
      '#ec4899',
      '#06b6d4',
      '#8b5cf6',
      '#ef4444',
      '#14b8a6',
      '#f59e0b',
      '#6366f1',
      '#84cc16',
      '#f43f5e',
      '#0ea5e9',
      '#a855f7',
      '#94a3b8',
    ],
  };
}
