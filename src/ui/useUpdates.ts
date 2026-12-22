import { useCallback, useEffect, useState } from 'react';
import { newerVersion, UPDATE_KEYS, type ReleaseCheck } from '../core/updates';
import { sendRuntimeMessage } from '../extension/protocol';

export function useUpdates() {
  const [enabled, setEnabled] = useState(true);
  const [ignored, setIgnored] = useState('');
  const [result, setResult] = useState<ReleaseCheck>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const check = useCallback(async (manual: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      const response = await sendRuntimeMessage({ type: 'CHECK_UPDATES', manual });
      if (!response.ok) setFailed(true);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
    const { enabled, ignored, result } = UPDATE_KEYS;
    const keys = [enabled, ignored, result];
    const refresh = async () => {
      const saved = await chrome.storage.local.get(keys);
      setEnabled(saved[enabled] !== false);
      setIgnored(saved[ignored] ?? '');
      setResult(saved[result]);
    };
    const changed = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && keys.some((key) => key in changes)) void refresh();
    };
    chrome.storage.onChanged.addListener(changed);
    void refresh();
    void check(false);
    return () => chrome.storage.onChanged.removeListener(changed);
  }, [check]);

  const version = newerVersion(result?.tag);
  const save = async (key: string, value: boolean | string) => {
    try {
      await chrome.storage.local.set({ [key]: value });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  return {
    enabled, result, busy, failed, version,
    notify: !!version && version !== ignored,
    toggle: (value: boolean) => save(UPDATE_KEYS.enabled, value),
    toggleIgnore: () => save(UPDATE_KEYS.ignored, version === ignored ? '' : version ?? ''),
    checkNow: () => check(true),
  };
}

export type Updates = ReturnType<typeof useUpdates>;
