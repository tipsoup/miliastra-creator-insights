import type { LocaleSetting } from '../i18n';

export type ThemeMode = 'system' | 'light' | 'dark';

export type MetricValueType =
  | 'METRIC_VALUE_TYPE_NORMAL'
  | 'METRIC_VALUE_TYPE_PER_TEN_THOUSAND'
  | 'METRIC_VALUE_TYPE_SCORE'
  | 'METRIC_VALUE_TYPE_SECOND'
  | string;

export type MetricCalculateType =
  | 'METRIC_CALCULATE_TYPE_ROUND'
  | 'METRIC_CALCULATE_TYPE_FLOOR'
  | 'METRIC_CALCULATE_TYPE_UNSPECIFIED'
  | string;

export interface ApiEnvelope<T> {
  retcode: number;
  message: string;
  data: T;
}

export interface MetricStatItem {
  metric_type: string;
  cur: string;
  cur_invalid: boolean;
  delta: string;
  delta_invalid: boolean;
  value_type: MetricValueType;
  calculate_type?: MetricCalculateType;
}

export interface DailyTrendStatItem {
  cur: string;
  delta: string;
  date: string;
  value_type: MetricValueType;
  cur_invalid: boolean;
}

export interface TrendSeriesItem {
  metric_type: string;
  delta_7_day?: string;
  delta_7_day_invalid?: boolean;
  delta_30_day?: string;
  delta_30_day_invalid?: boolean;
  daily_info?: string[];
  daily_stats?: DailyTrendStatItem[];
  [key: string]: unknown;
}

export interface BasicInfoData {
  current_role_account?: {
    region: string;
    uid: string;
    region_name?: string;
    avatar_url?: string;
  };
  ra_game_info?: {
    avatar_url?: string;
    head_icon?: string;
    avatar_icon?: string;
    nickname?: string;
  };
  data_center_refresh_hours?: Record<string, number>;
}

export interface UserInfoData {
  today_str: string;
  today_stats: MetricStatItem[];
  trend_data: TrendSeriesItem[];
}

export interface StageBaseInfo {
  uid: string;
  region: string;
  stage_id: string;
  stage_name: string;
  cover_url?: string;
  latest_online_time?: number;
  first_online_time?: number;
  publish_time?: number;
  create_time?: number;
  game_list_status?: string;
}

export interface StageListItem {
  base_info: StageBaseInfo;
  today_stats: MetricStatItem[];
}

export interface StageListData {
  stage_list: StageListItem[];
  total?: number;
}

export interface DurationDistributionItem {
  bucket?: string;
  label?: string;
  count?: string | number;
  ratio?: string | number;
  [key: string]: unknown;
}

export interface StageDetailData {
  today_str: string;
  stage_info: StageBaseInfo;
  today_stats: MetricStatItem[];
  trend_data: TrendSeriesItem[];
  duration_distribution?: DurationDistributionItem[];
  play_duration_distribution?: DurationDistributionItem[];
  [key: string]: unknown;
}

export interface AccountProfile {
  accountKey: string; // `${region}:${uid}`
  uid: string;
  region: string;
  regionName: string;
  nickname: string;
  avatarUrl?: string;
  refreshHours?: Record<string, number>;
  updatedAt: number;
}

export interface StoredMetricPoint {
  rawCur: number | null;
  rawDelta: number | null;
  curInvalid: boolean;
  deltaInvalid: boolean;
  valueType: MetricValueType;
}

export interface DailyUserRecord {
  id: string; // `${accountKey}:${date}`
  accountKey: string;
  date: string; // YYYY-MM-DD
  metrics: Record<string, StoredMetricPoint>;
  updatedAt: number;
}

export interface StageInfoRecord {
  id: string; // `${accountKey}:${stageId}`
  accountKey: string;
  stageId: string;
  stageName: string;
  coverUrl?: string;
  latestOnlineTime?: number;
  firstOnlineTime?: number;
  gameListStatus?: string;
  latestTodayStr?: string;
  latestStats: Record<string, StoredMetricPoint>;
  durationDistribution?: Array<{ label: string; value: number }>;
  updatedAt: number;
}

export interface DailyStageRecord {
  id: string; // `${accountKey}:${stageId}:${date}`
  accountKey: string;
  stageId: string;
  date: string;
  metrics: Record<string, StoredMetricPoint>;
  updatedAt: number;
}

export type SolverMode =
  | 'plaintext'
  | 'flat'
  | 'quantized_floor'
  | 'quantized_round'
  | 'continuous_ratio'
  | 'svg_fallback'
  | 'unsolvable';

export type TrustLevel = 'exact' | 'high' | 'ambiguous' | 'untrusted';

export interface SolverCandidate {
  spanDelta: number;
  loss: number;
  maxErr: number;
  rmsErr: number;
  values: number[];
}

export interface SolverResult {
  mode: SolverMode;
  trustLevel: TrustLevel;
  dates: string[];
  validMask: boolean[];
  rawValues: Array<number | null>;
  relativeValues: Array<number | null>; // reconstructed [0, spanDelta]
  dailyDeltas: Array<number | null>;
  spanDelta: number | null;
  quantizationScale: number | null;
  rmsError: number;
  maxError: number;
  candidates: SolverCandidate[];
  hasMultiplicativeAmbiguity: boolean;
  reasonCodes: string[];
  diagnosticMessage: string;
}

export interface StepVerificationRow {
  levelIndex: number;
  datesLabel: string;
  reconstructedRelative: number;
  reconstructedAbsolute: number | null;
  observedQuantized: number | null;
  theoreticalQuantized: number | null;
}

export interface SubscriberWindowRecord {
  id: string; // `${accountKey}:${endDate}`
  accountKey: string;
  endDate: string;
  dates: string[];
  validMask: boolean[];
  rawValues: Array<number | null>;
  source: 'api' | 'svg';
  solverResult: SolverResult;
  updatedAt: number;
}

export interface SubscriberAnchor {
  id: string; // `${accountKey}:${date}`
  accountKey: string;
  date: string;
  absoluteCount: number;
  note?: string;
  source: 'manual' | 'probe' | 'auto_zero';
  createdAt: number;
}

export interface StitchedSubscriberPoint {
  date: string;
  relativeValue: number | null;
  absoluteCount: number | null;
  dailyDelta: number | null;
  trustLevel: TrustLevel;
  isValid: boolean;
  sourceWindowEndDate: string;
}

export interface StitchedSeriesResult {
  points: StitchedSubscriberPoint[];
  latestAbsoluteCount: number | null;
  latestDelta: number | null;
  total30DaySpan: number | null;
  overallTrust: TrustLevel;
  hasAnchor: boolean;
  anchorUsed: SubscriberAnchor | null;
  hasStitchConflict: boolean;
  reasonCodes: string[];
  diagnosticMessage: string;
}

export interface PendingBookmarkDetail {
  id: string;
  accountKey: string;
  stageId: string;
  stageName: string;
  replyId: string;
  note: string;
  updatedAt: number;
  reviewContent: string;
  reviewUserName: string;
  isRecommend: boolean | null;
  createdTimeStr: string;
}

export type PlusOneProbeResult =
  | { ok: false; estimatedTotalOrSpan: null; roundedInteger: null; residual: null }
  | { ok: true; estimatedTotalOrSpan: number; roundedInteger: number; residual: number };

export interface StageSubReply {
  replyId: string;
  uid: string;
  userName: string;
  avatarUrl?: string;
  replyToUid?: string;
  replyToUserName?: string;
  content: string;
  createdTs: number;
  createdDate: string;
  createdTimeStr?: string;
  isRecommend: boolean;
  likeCount: number;
}

export type ReviewBookmarkStatus = 'reference' | 'todo' | 'done';

export interface ReviewBookmarkRecord {
  id: string; // `${accountKey}:${stageId}:${replyId}`
  accountKey: string;
  stageId: string;
  replyId: string;
  status: ReviewBookmarkStatus;
  note?: string;
  createdAt: number;
  updatedAt: number;
}

export interface StageReviewRecord {
  id: string; // `${accountKey}:${stageId}:${replyKey}`
  accountKey: string;
  stageId: string;
  replyId: string;
  floorId: number | null;
  uid: string;
  userName: string;
  avatarUrl?: string;
  content: string;
  createdTs: number;
  createdDate: string; // YYYY-MM-DD
  createdTimeStr: string;
  ipRegion: string;
  isRecommend: boolean;
  likeCount: number;
  replyCount: number;
  isOwner: boolean;
  subs: StageSubReply[];
}

export interface CreatorPrivilegeItem {
  name: string;
  desc?: string;
  countText?: string;
  unlocked: boolean;
  unlockLevel?: number;
  iconUrl?: string;
}

export interface CreatorTierMilestone {
  level: number;
  name: string;
  privileges: string[];
}

export interface CreatorLevelRecord {
  accountKey: string;
  level: number;
  levelName: string;
  exp: number;
  nextExp: number;
  privileges: CreatorPrivilegeItem[];
  tiers: CreatorTierMilestone[];
  updatedAt: number;
}

export interface StageUpdateLogItem {
  version: string;
  title: string;
  content: string;
  hasContent?: boolean;
  publishedAt: number;
  publishedDate: string;
}

export interface StageUpdateLogRecord {
  id: string; // `${accountKey}:${stageId}`
  accountKey: string;
  stageId: string;
  logs: StageUpdateLogItem[];
  lastSyncAt: number;
  sourceNote?: string;
}

export interface ReviewIntegrityChecks {
  countMatchesTotal: boolean;
  replyIdUnique: boolean;
  floorIdentity: boolean;
  noDegradedPass: boolean;
  allPassesProduced: boolean;
  floorIdPresent: boolean;
}

export interface ReviewSyncMetaRecord {
  id: string; // `${accountKey}:${stageId}`
  accountKey: string;
  stageId: string;
  totalExpected: number;
  fetchedCount: number;
  goodCount: number;
  badCount: number;
  passed: boolean;
  checks: ReviewIntegrityChecks;
  lastSyncAt: number;
  error?: string;
  syncMode?: 'incremental' | 'full';
  pendingSubFloors?: number;
  noChange?: boolean;
}

export interface StageReviewsBundle {
  meta: ReviewSyncMetaRecord | null;
  reviews: StageReviewRecord[];
  templateContents: string[];
}

export type HealthSeverity = 'info' | 'warning' | 'error' | 'upgrade_required';

export interface HealthLogEntry {
  id: string;
  accountKey: string;
  timestamp: number;
  severity: HealthSeverity;
  code: string;
  title: string;
  detail: string;
  endpoint?: string;
}

export type FocusMode = 'full' | 'unique_only';
export type FontPreset = 'system' | 'mono' | 'serif' | 'custom';

export interface PinnedSidebarStage {
  accountKey: string;
  stageId: string;
  order: number;
}

export interface CustomFontRecord {
  id: 'active';
  fileName: string;
  mimeType: string;
  data: ArrayBuffer;
  updatedAt: number;
}

export interface FullBackupExportOptions {
  includeAccountsAndDaily: boolean;
  includeSubscribers: boolean;
  includeStages: boolean;
  includeReviews: boolean;
  includeCreatorLevels: boolean;
  includeUpdateLogs: boolean;
  includeSettings: boolean;
  includeHealthLogs: boolean;
}

export interface ExtensionSettings {
  theme: ThemeMode;
  locale: LocaleSetting;
  activeAccountKey: string | null;
  inPageLinkEnabled: boolean;
  stageDetailDelayMs: number;
  showReviewerIp: boolean;
  showReviewerAvatar: boolean;
  tierAccentEnabled: boolean;
  focusMode: FocusMode;
  showDailyDeltaBars: boolean;
  showVersionBands: boolean;
  fontPreset: FontPreset;
  customFontFamily: string;
  customFontName: string;
  fontSizePx: number;
  syncCooldownSec: number;
  fullSyncCooldownSec: number;
  hasEverPinnedStage: boolean;
  hasSeenFullModeTip?: boolean;
  pinnedSidebarStages: PinnedSidebarStage[];
  lastSyncAt: number | null;
  lastSyncStatus: 'idle' | 'ok' | 'warning' | 'error';
  badgeSeverity: HealthSeverity | null;
}

export interface DashboardSnapshot {
  settings: ExtensionSettings;
  accounts: AccountProfile[];
  activeAccount: AccountProfile | null;
  creatorLevel: CreatorLevelRecord | null;
  dailyUser: DailyUserRecord[];
  stages: StageInfoRecord[];
  dailyStage: DailyStageRecord[];
  subscriberWindows: SubscriberWindowRecord[];
  anchors: SubscriberAnchor[];
  stitchedSubscribers: StitchedSeriesResult | null;
  healthLogs: HealthLogEntry[];
}

export interface BackupPayloadData {
  accounts: AccountProfile[];
  dailyUser: DailyUserRecord[];
  stages: StageInfoRecord[];
  dailyStage: DailyStageRecord[];
  subscriberWindows: SubscriberWindowRecord[];
  anchors: SubscriberAnchor[];
  healthLogs: HealthLogEntry[];
  stageReviews?: StageReviewRecord[];
  reviewSyncMeta?: ReviewSyncMetaRecord[];
  reviewBookmarks?: ReviewBookmarkRecord[];
  creatorLevels?: CreatorLevelRecord[];
  stageUpdateLogs?: StageUpdateLogRecord[];
  settings?: Partial<ExtensionSettings>;
}

export interface BackupEnvelopeV1 {
  schema: 'miliastra-creator-insights-backup';
  version: 1;
  exportedAt: string;
  appVersion: string;
  checksumSha256: string;
  payload: BackupPayloadData;
}

export type ImportMode = 'merge' | 'replace';

export interface ImportPreviewDetails {
  newAccounts: string[];
  newCreatorDateRange: string | null;
  newStages: Array<{ stageId: string; stageName: string }>;
  newAnchorDates: string[];
}

export interface ImportPreviewDiff {
  valid: boolean;
  checksumValid: boolean;
  error?: string;
  exportedAt?: string;
  counts: {
    accounts: { incoming: number; newItems: number; updatedItems: number };
    dailyUser: { incoming: number; newItems: number; updatedItems: number };
    stages: { incoming: number; newItems: number; updatedItems: number };
    dailyStage: { incoming: number; newItems: number; updatedItems: number };
    subscriberWindows: { incoming: number; newItems: number; updatedItems: number };
    anchors: { incoming: number; newItems: number; updatedItems: number };
    stageReviews: { incoming: number; newItems: number; updatedItems: number };
  };
  details?: ImportPreviewDetails;
}
