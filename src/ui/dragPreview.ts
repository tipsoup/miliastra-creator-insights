import type React from 'react';

/**
 * Renders a compact, theme-aware drag pill instead of the browser's raw cover <img> ghost.
 */
export function setStageDragPreview(e: React.DragEvent, stageName: string): void {
  if (!e.dataTransfer || typeof document === 'undefined') return;
  try {
    const style = getComputedStyle(document.documentElement);
    const bg = style.getPropertyValue('--bg-card').trim() || '#1e2230';
    const border = style.getPropertyValue('--accent').trim() || '#6366f1';
    const text = style.getPropertyValue('--text-primary').trim() || '#f1f5f9';

    const pill = document.createElement('div');
    pill.style.position = 'fixed';
    pill.style.top = '-9999px';
    pill.style.left = '-9999px';
    pill.style.pointerEvents = 'none';
    pill.style.display = 'inline-flex';
    pill.style.alignItems = 'center';
    pill.style.gap = '7px';
    pill.style.padding = '6px 11px';
    pill.style.borderRadius = '8px';
    pill.style.background = bg;
    pill.style.border = `1px solid ${border}`;
    pill.style.color = text;
    pill.style.fontSize = '12px';
    pill.style.fontWeight = '600';
    pill.style.fontFamily = style.getPropertyValue('--font-sans').trim() || 'sans-serif';
    pill.style.boxShadow = '0 6px 18px rgba(0, 0, 0, 0.28)';
    pill.style.maxWidth = '220px';
    pill.style.whiteSpace = 'nowrap';
    pill.style.overflow = 'hidden';
    pill.style.textOverflow = 'ellipsis';

    const dot = document.createElement('span');
    dot.style.width = '7px';
    dot.style.height = '7px';
    dot.style.borderRadius = '999px';
    dot.style.background = border;
    dot.style.flexShrink = '0';

    const label = document.createElement('span');
    label.textContent = stageName || 'Stage';
    label.style.overflow = 'hidden';
    label.style.textOverflow = 'ellipsis';

    pill.appendChild(dot);
    pill.appendChild(label);
    document.body.appendChild(pill);

    e.dataTransfer.setDragImage(pill, 16, 16);
    requestAnimationFrame(() => {
      pill.remove();
    });
  } catch {
    // Ignore drag image failures on unsupported platforms
  }
}
