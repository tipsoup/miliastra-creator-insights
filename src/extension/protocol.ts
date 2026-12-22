import type {
  DashboardSnapshot,
  ExtensionSettings,
  FullBackupExportOptions,
  ImportMode,
  ImportPreviewDiff,
  ReviewBookmarkRecord,
  SubscriberAnchor,
} from '../core/types';

export const WINDOW_MSG_SOURCE = 'mci-main-observer-v1';
export const WINDOW_CMD_SOURCE = 'mci-isolated-cmd-v1';

export type CapturedEndpointKind =
  | 'basic_info'
  | 'homepage'
  | 'get_user_info'
  | 'get_stage_list'
  | 'get_stage_detail'
  | 'get_level_detail';

const CREATOR_HOSTS = new Set([
  'api-micreator.mihoyo.com',
  'sg-api-hoyocreators.hoyoverse.com',
  'api-os-micreator.hoyoverse.com',
]);

const CREATOR_PATHS = new Map<string, CapturedEndpointKind>([
  ['creator/basic_info', 'basic_info'],
  ['creator/homepage', 'homepage'],
  ['data/get_user_info', 'get_user_info'],
  ['data/get_stage_list', 'get_stage_list'],
  ['data/get_stage_detail', 'get_stage_detail'],
  ['creator_level/get_level_detail', 'get_level_detail'],
]);

export function matchCreatorEndpoint(raw: string): CapturedEndpointKind | null {
  if (typeof raw !== 'string') return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        !CREATOR_HOSTS.has(url.hostname)) return null;
    const prefix = '/kolugc_hch/common/v1/';
    if (!url.pathname.startsWith(prefix)) return null;
    const path = url.pathname.slice(prefix.length).replace(/\/$/, '');
    return CREATOR_PATHS.get(path) ?? null;
  } catch {
    return null;
  }
}

export interface WindowCapturedMessage {
  source: typeof WINDOW_MSG_SOURCE;
  kind: 'API_RESPONSE' | 'SYNC_DONE' | 'SYNC_ERROR';
  endpointKind?: CapturedEndpointKind;
  url?: string;
  payload?: unknown;
  error?: string;
  noChange?: boolean;
}

export interface StageSyncFingerprint {
  latestTodayStr?: string;
  latestOnlineTime?: number;
  statsSig: string;
}

export interface WindowSyncCommand {
  source: typeof WINDOW_CMD_SOURCE;
  kind: 'ACTIVE_SYNC_REQUEST';
  uid: string;
  region: string;
  stageDetailDelayMs: number;
  minimalMode?: boolean;
  knownUserTodayStr?: string;
  knownUserStatsSig?: string;
  knownStageCount?: number;
  knownStageFingerprints?: Record<string, StageSyncFingerprint>;
}

export type RuntimeMessage =
  | { type: 'CHECK_UPDATES'; manual: boolean }
  | { type: 'INGEST_API'; endpointKind: CapturedEndpointKind; url: string; payload: unknown }
  | { type: 'INGEST_SVG_FALLBACK'; dates: string[]; pathD: string }
  | { type: 'GET_LINK_SETTINGS' }
  | { type: 'GET_STATE'; accountKey?: string | null }
  | { type: 'SET_SETTINGS'; patch: Partial<ExtensionSettings> }
  | { type: 'ADD_ANCHOR'; accountKey: string; date: string; absoluteCount: number; note?: string; source?: SubscriberAnchor['source'] }
  | { type: 'DELETE_ANCHOR'; anchorId: string }
  | { type: 'TRIGGER_SYNC' }
  | { type: 'TRIGGER_FULL_SYNC' }
  | { type: 'EXPORT_BACKUP'; options?: FullBackupExportOptions }
  | { type: 'PREVIEW_IMPORT'; rawText: string }
  | { type: 'APPLY_IMPORT'; rawText: string; mode: ImportMode }
  | { type: 'CLEAR_ACCOUNT'; accountKey: string }
  | { type: 'CLEAR_ALL' }
  | { type: 'OPEN_DASHBOARD'; route?: string }
  | { type: 'GET_STAGE_REVIEWS'; accountKey: string; stageId: string }
  | { type: 'SYNC_STAGE_REVIEWS'; accountKey: string; stageId: string; region: string; forceFull?: boolean }
  | {
      type: 'FETCH_FLOOR_SUB_REPLIES';
      accountKey: string;
      stageId: string;
      region: string;
      reviewId: string;
      parentReplyId: string;
    }
  | { type: 'GET_STAGE_BOOKMARKS'; accountKey: string; stageId: string }
  | { type: 'GET_ACCOUNT_PENDING_BOOKMARKS'; accountKey: string }
  | { type: 'SET_REVIEW_BOOKMARK'; bookmark: ReviewBookmarkRecord }
  | { type: 'DELETE_REVIEW_BOOKMARK'; bookmarkId: string }
  | { type: 'GET_STAGE_UPDATE_LOG'; accountKey: string; stageId: string }
  | { type: 'SYNC_STAGE_UPDATE_LOG'; accountKey: string; stageId: string; region: string };

export interface RuntimeResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  cooldownUntil?: number;
  noChange?: boolean;
  rollbackFailed?: boolean;
}

export async function sendRuntimeMessage<T = unknown>(
  msg: RuntimeMessage
): Promise<RuntimeResponse<T>> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage(msg, (resp: RuntimeResponse<T> | undefined) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(resp ?? { ok: false, error: '未收到后台响应' });
      });
    } catch (err) {
      resolve({
        ok: false,
        error: err instanceof Error ? err.message : '消息发送失败',
      });
    }
  });
}

export type StateSnapshotResponse = DashboardSnapshot;
export type PreviewImportResponse = ImportPreviewDiff;
