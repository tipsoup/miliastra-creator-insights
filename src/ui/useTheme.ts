import { useEffect, useState } from 'react';
import type { ThemeMode } from '../core/types';

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  if (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches
  ) {
    return 'dark';
  }
  return 'light';
}

export function applyThemeToDom(mode: ThemeMode): 'light' | 'dark' {
  const resolved = resolveTheme(mode);
  document.documentElement.setAttribute('data-theme', resolved);
  try {
    localStorage.setItem('mci_theme_mode', mode);
  } catch {
    // ignore storage restriction
  }
  return resolved;
}

export function useTheme(mode: ThemeMode): 'light' | 'dark' {
  const [resolved, setResolved] = useState<'light' | 'dark'>(() =>
    applyThemeToDom(mode)
  );

  useEffect(() => {
    setResolved(applyThemeToDom(mode));
    if (mode !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => setResolved(applyThemeToDom('system'));
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [mode]);

  return resolved;
}
