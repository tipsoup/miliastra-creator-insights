(() => {
  try {
    const saved = localStorage.getItem('mci_theme_mode') || 'system';
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    const resolved = saved === 'system' ? (prefersDark ? 'dark' : 'light') : saved;
    document.documentElement.setAttribute('data-theme', resolved === 'dark' ? 'dark' : 'light');
    const rawSize = Number(localStorage.getItem('mci_font_size_px'));
    const fontSizePx = Number.isFinite(rawSize)
      ? Math.min(17, Math.max(11, Math.round(rawSize)))
      : 13;
    document.documentElement.style.setProperty('--font-size-base', `${fontSizePx}px`);
    document.documentElement.style.setProperty('--font-scale', (fontSizePx / 13).toFixed(4));
  } catch {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
