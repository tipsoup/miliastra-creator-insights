export const LAST_BACKUP_EXPORT_KEY = 'mci_last_backup_export_at';

export async function recordBackupExportNow(): Promise<void> {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      await chrome.storage.local.set({ [LAST_BACKUP_EXPORT_KEY]: Date.now() });
    }
  } catch {
    // ignore device-local storage errors
  }
}

export async function getLastBackupExportAt(): Promise<number | null> {
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      const res = await chrome.storage.local.get(LAST_BACKUP_EXPORT_KEY);
      const val = res?.[LAST_BACKUP_EXPORT_KEY];
      return typeof val === 'number' && Number.isFinite(val) ? val : null;
    }
  } catch {
    // ignore
  }
  return null;
}

export interface BackupReminderState {
  shouldRemind: boolean;
  reason: 'never' | 'stale' | null;
  daysSinceExport: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function computeBackupReminderState(
  archivedDays: number,
  lastExportAt: number | null,
  now = Date.now()
): BackupReminderState {
  if (archivedDays < 7) {
    return { shouldRemind: false, reason: null, daysSinceExport: null };
  }
  if (lastExportAt === null || !Number.isFinite(lastExportAt) || lastExportAt <= 0) {
    return { shouldRemind: true, reason: 'never', daysSinceExport: null };
  }
  const days = Math.max(0, Math.floor((now - lastExportAt) / DAY_MS));
  if (days >= 30) {
    return { shouldRemind: true, reason: 'stale', daysSinceExport: days };
  }
  return { shouldRemind: false, reason: null, daysSinceExport: days };
}
