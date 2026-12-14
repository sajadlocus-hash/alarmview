import fs from 'node:fs';
import path from 'node:path';
import { asc, desc, eq, and } from 'drizzle-orm';
import type { Response } from 'express';
import {
  db,
  ensurePostgresSchema,
  isCloudSqlSocketAvailable,
  isSqlConfigured,
  isTransientPgError,
} from '../src/db/index.ts';
import {
  lcwActivityLogs,
  lcwApiProfiles,
  lcwControlConfig,
  lcwUsageStats,
} from '../src/db/schema.ts';
import type {
  ApiProfileStatus,
  ApiSelectionMode,
  CoinItem,
  CreditBudgetEstimate,
  LcwActivityLogEntry,
  LcwAnalyticsSummary,
  LcwApiProfileSummary,
  LcwControlCenterSnapshot,
  LcwControlConfigData,
  MarketOverview,
  QuoteCurrency,
} from '../src/liveCoinWatch/shared/types.ts';
import {
  decryptApiKey,
  encryptApiKey,
  hashApiKey,
  maskApiKey,
} from './lcwCrypto.ts';
import { getDynamicApiKey } from './adminConfig.ts';

const LCW_API_BASE = 'https://api.livecoinwatch.com';
const REQUESTS_PER_SYNC_CYCLE = 3; // /overview + /coins/list (rank) + /coins/list (volume)
const CREDITS_PER_REQUEST = 1;
const RATE_LIMIT_COOLDOWN_MS = 90_000;
const RECOVERY_CHECK_INTERVAL_MS = 60_000;

export const DEFAULT_CONTROL_CONFIG = {
  selectionMode: 'automatic' as ApiSelectionMode,
  activeProfileId: null as number | null,
  syncRunning: true,
  refreshIntervalSeconds: 30,
  maxRequestsPerMinute: 40,
  maxRequestsPerHour: 1200,
  maxRequestsPerDay: 9000,
  dailyCreditReserve: 500,
  maxSimultaneousRequests: 4,
  requestTimeoutMs: 10_000,
  retryCount: 2,
  retryDelayMs: 1_000,
  adminPreferences: {} as Record<string, unknown>,
};

interface InternalProfile {
  id: number;
  name: string;
  encryptedApiKey: string;
  keyHash: string;
  maskedKey: string;
  enabled: boolean;
  priority: number;
  status: ApiProfileStatus;
  dailyCreditLimit: number | null;
  remainingCredits: number | null;
  usedCredits: number;
  requestsToday: number;
  usageDate: string;
  totalResponseTimeMs: number;
  responseCount: number;
  lastSuccessAt: Date | null;
  lastError: string | null;
  lastErrorAt: Date | null;
  rateLimitedUntil: Date | null;
  lastCheckedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

interface InternalConfig {
  selectionMode: ApiSelectionMode;
  activeProfileId: number | null;
  syncRunning: boolean;
  refreshIntervalSeconds: number;
  maxRequestsPerMinute: number;
  maxRequestsPerHour: number;
  maxRequestsPerDay: number;
  dailyCreditReserve: number;
  maxSimultaneousRequests: number;
  requestTimeoutMs: number;
  retryCount: number;
  retryDelayMs: number;
  adminPreferences: Record<string, unknown>;
  updatedAt: Date;
}

export interface SharedMarketSnapshot {
  overview: MarketOverview | null;
  coinsUSD: { coins: CoinItem[]; source: string; updatedAt: number } | null;
  coinsBTC: { coins: CoinItem[]; source: string; updatedAt: number } | null;
  lastSyncAt: number | null;
  activeProfileName: string | null;
}

interface SseClient {
  id: string;
  res: Response;
  currency: QuoteCurrency;
  heartbeat: ReturnType<typeof setInterval>;
}

const VALID_STATUSES = new Set<ApiProfileStatus>([
  'ACTIVE',
  'READY',
  'LOW CREDITS',
  'EXHAUSTED',
  'RATE LIMITED',
  'INVALID',
  'OFFLINE',
  'DISABLED',
]);

function utcDateKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function utcHourBucket(now = new Date()): string {
  return now.toISOString().slice(0, 13);
}

function sanitizeStatus(raw: string | null | undefined): ApiProfileStatus {
  if (raw && VALID_STATUSES.has(raw as ApiProfileStatus)) {
    return raw as ApiProfileStatus;
  }
  return 'READY';
}

function sanitizeSelectionMode(raw: unknown): ApiSelectionMode {
  if (raw === 'manual' || raw === 'priority' || raw === 'automatic') {
    return raw;
  }
  return 'automatic';
}

function parseAdminPrefs(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

class LcwHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function collapseOneLine(text: string, maxLen = 220): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1)}…`;
}

function formatLcwHttpErrorMessage(
  status: number,
  rawText: string,
  statusText: string,
): string {
  const trimmed = rawText.trim();
  if (trimmed) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { code?: unknown; status?: unknown; description?: unknown; message?: unknown };
        status?: unknown;
        description?: unknown;
        message?: unknown;
      };
      const errObj = parsed?.error && typeof parsed.error === 'object' ? parsed.error : null;
      const errStatus =
        typeof errObj?.status === 'string' && errObj.status.trim()
          ? errObj.status.trim()
          : typeof parsed?.status === 'string' && parsed.status.trim()
            ? parsed.status.trim()
            : '';
      const errDesc =
        typeof errObj?.description === 'string' && errObj.description.trim()
          ? errObj.description.trim()
          : typeof errObj?.message === 'string' && errObj.message.trim()
            ? errObj.message.trim()
            : typeof parsed?.description === 'string' && parsed.description.trim()
              ? parsed.description.trim()
              : typeof parsed?.message === 'string' && parsed.message.trim()
                ? parsed.message.trim()
                : '';

      if (errStatus || errDesc) {
        const label = errStatus ? ` (${collapseOneLine(errStatus, 48)})` : '';
        const detail = errDesc ? `: ${collapseOneLine(errDesc, 160)}` : '';
        return `LiveCoinWatch HTTP ${status}${label}${detail}`;
      }
    } catch {
      // Upstream body was non-JSON (e.g. HTML gateway page or plain text)
    }
    if (trimmed.startsWith('<')) {
      return `LiveCoinWatch HTTP ${status}: ${collapseOneLine(statusText || 'Upstream gateway error', 120)}`;
    }
    return `LiveCoinWatch HTTP ${status}: ${collapseOneLine(trimmed, 160)}`;
  }
  return `LiveCoinWatch HTTP ${status}: ${collapseOneLine(statusText || 'Upstream error', 120)}`;
}

let initialized = false;
let loadedFromSql = false;
let initPromise: Promise<void> | null = null;
let lastTransientSqlWarnAt = 0;
let runtimeConfig: InternalConfig = {
  ...DEFAULT_CONTROL_CONFIG,
  updatedAt: new Date(),
};
let runtimeProfiles: InternalProfile[] = [];

function canUseSql(): boolean {
  return isSqlConfigured() && isCloudSqlSocketAvailable();
}

function warnTransientSql(operation: string, err?: unknown): void {
  const now = Date.now();
  if (now - lastTransientSqlWarnAt < 60_000) return;
  lastTransientSqlWarnAt = now;
  const detail = err
    ? `: ${collapseOneLine(err instanceof Error ? err.message : String(err), 140)}`
    : '';
  console.warn(
    `[LCW Control] Cloud SQL temporarily unavailable during ${operation}; using in-memory/local fallback${detail}`,
  );
}

// Local JSON-backed fallback state used when PostgreSQL is unconfigured or transiently unavailable
const LOCAL_LCW_STORE_PATH = path.resolve(
  process.cwd(),
  'data',
  'lcw-control-center.json',
);
let localNextProfileId = 1;
let localNextLogId = 1;
const localActivityLogs: LcwActivityLogEntry[] = [];
const localUsageStats = new Map<
  string,
  {
    bucketHour: string;
    profileId: number | null;
    requestsCount: number;
    creditsConsumed: number;
    errorCount: number;
    totalLatencyMs: number;
    failoverCount: number;
  }
>();

interface LocalLcwStorePayload {
  nextProfileId: number;
  config: Omit<InternalConfig, 'updatedAt'> & { updatedAt: string };
  profiles: Array<
    Omit<
      InternalProfile,
      | 'lastSuccessAt'
      | 'lastErrorAt'
      | 'rateLimitedUntil'
      | 'lastCheckedAt'
      | 'createdAt'
      | 'updatedAt'
    > & {
      lastSuccessAt: string | null;
      lastErrorAt: string | null;
      rateLimitedUntil: string | null;
      lastCheckedAt: string | null;
      createdAt: string;
      updatedAt: string;
    }
  >;
}

function saveLocalFallbackStore(force = false): void {
  if (isSqlConfigured() && !force) return;
  try {
    fs.mkdirSync(path.dirname(LOCAL_LCW_STORE_PATH), { recursive: true });
    const payload: LocalLcwStorePayload = {
      nextProfileId: localNextProfileId,
      config: {
        ...runtimeConfig,
        updatedAt: runtimeConfig.updatedAt.toISOString(),
      },
      profiles: runtimeProfiles.map((p) => ({
        ...p,
        lastSuccessAt: p.lastSuccessAt ? p.lastSuccessAt.toISOString() : null,
        lastErrorAt: p.lastErrorAt ? p.lastErrorAt.toISOString() : null,
        rateLimitedUntil: p.rateLimitedUntil
          ? p.rateLimitedUntil.toISOString()
          : null,
        lastCheckedAt: p.lastCheckedAt ? p.lastCheckedAt.toISOString() : null,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
      })),
    };
    fs.writeFileSync(
      LOCAL_LCW_STORE_PATH,
      JSON.stringify(payload, null, 2),
      'utf8',
    );
  } catch (err) {
    console.warn('[LCW Control] Local store write skipped:', err);
  }
}

function loadLocalFallbackStore(): void {
  if (!fs.existsSync(LOCAL_LCW_STORE_PATH)) return;
  try {
    const raw = fs.readFileSync(LOCAL_LCW_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalLcwStorePayload>;
    if (typeof parsed.nextProfileId === 'number' && parsed.nextProfileId >= 1) {
      localNextProfileId = Math.floor(parsed.nextProfileId);
    }
    if (parsed.config && typeof parsed.config === 'object') {
      runtimeConfig = {
        ...DEFAULT_CONTROL_CONFIG,
        ...parsed.config,
        selectionMode: sanitizeSelectionMode(parsed.config.selectionMode),
        updatedAt: parsed.config.updatedAt
          ? new Date(parsed.config.updatedAt)
          : new Date(),
      };
    }
    if (Array.isArray(parsed.profiles)) {
      runtimeProfiles = parsed.profiles.map((p) => ({
        ...p,
        status: sanitizeStatus(p.status),
        lastSuccessAt: p.lastSuccessAt ? new Date(p.lastSuccessAt) : null,
        lastErrorAt: p.lastErrorAt ? new Date(p.lastErrorAt) : null,
        rateLimitedUntil: p.rateLimitedUntil
          ? new Date(p.rateLimitedUntil)
          : null,
        lastCheckedAt: p.lastCheckedAt ? new Date(p.lastCheckedAt) : null,
        createdAt: p.createdAt ? new Date(p.createdAt) : new Date(),
        updatedAt: p.updatedAt ? new Date(p.updatedAt) : new Date(),
      }));
      const maxId = runtimeProfiles.reduce((acc, item) => Math.max(acc, item.id), 0);
      if (localNextProfileId <= maxId) {
        localNextProfileId = maxId + 1;
      }
    }
  } catch (err) {
    console.warn('[LCW Control] Failed to parse local store, starting fresh:', err);
  }
}

// Sliding-window server-side rate limiter timestamps (ms)
const recentRequestTimestamps: number[] = [];
let todayGlobalRequests = 0;
let todayGlobalDate = utcDateKey();

// Concurrency semaphore enforcing maxSimultaneousRequests
let activeRequests = 0;
const concurrencyWaiters: Array<() => void> = [];

// Centralized scheduler & recovery loop state
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncInFlight = false;
let lastRecoveryCheckAt = 0;
let hasLoggedNoRunnableWarning = false;
let syncCollectorFn: ((force: boolean) => Promise<void>) | null = null;

// Shared market snapshot served to all Telegram Mini App users
const sharedMarket: SharedMarketSnapshot = {
  overview: null,
  coinsUSD: null,
  coinsBTC: null,
  lastSyncAt: null,
  activeProfileName: null,
};

// Connected SSE clients
const sseClients = new Map<string, SseClient>();

async function acquireConcurrencySlot(): Promise<void> {
  const limit = Math.max(1, runtimeConfig.maxSimultaneousRequests);
  if (activeRequests < limit) {
    activeRequests += 1;
    return;
  }
  await new Promise<void>((resolve) => {
    concurrencyWaiters.push(() => {
      activeRequests += 1;
      resolve();
    });
  });
}

function releaseConcurrencySlot(): void {
  activeRequests = Math.max(0, activeRequests - 1);
  const limit = Math.max(1, runtimeConfig.maxSimultaneousRequests);
  while (activeRequests < limit && concurrencyWaiters.length > 0) {
    const next = concurrencyWaiters.shift();
    if (next) next();
  }
}

function checkAndRecordGlobalLimits(): { ok: boolean; reason?: string } {
  const now = Date.now();
  const today = utcDateKey(new Date(now));
  if (today !== todayGlobalDate) {
    todayGlobalDate = today;
    todayGlobalRequests = 0;
  }

  // Prune timestamps older than 1 hour
  const oneHourAgo = now - 3_600_000;
  while (
    recentRequestTimestamps.length > 0 &&
    recentRequestTimestamps[0] < oneHourAgo
  ) {
    recentRequestTimestamps.shift();
  }

  const oneMinuteAgo = now - 60_000;
  let reqLastMinute = 0;
  for (let i = recentRequestTimestamps.length - 1; i >= 0; i -= 1) {
    if (recentRequestTimestamps[i] >= oneMinuteAgo) {
      reqLastMinute += 1;
    } else {
      break;
    }
  }
  const reqLastHour = recentRequestTimestamps.length;

  if (reqLastMinute >= runtimeConfig.maxRequestsPerMinute) {
    return {
      ok: false,
      reason: `Server rate limit reached (${runtimeConfig.maxRequestsPerMinute} req/min).`,
    };
  }
  if (reqLastHour >= runtimeConfig.maxRequestsPerHour) {
    return {
      ok: false,
      reason: `Server hourly request limit reached (${runtimeConfig.maxRequestsPerHour} req/hr).`,
    };
  }
  if (todayGlobalRequests >= runtimeConfig.maxRequestsPerDay) {
    return {
      ok: false,
      reason: `Server daily request limit reached (${runtimeConfig.maxRequestsPerDay} req/day).`,
    };
  }

  recentRequestTimestamps.push(now);
  todayGlobalRequests += 1;
  return { ok: true };
}

function getRequestsInLastMinute(): number {
  const cutoff = Date.now() - 60_000;
  let count = 0;
  for (let i = recentRequestTimestamps.length - 1; i >= 0; i -= 1) {
    if (recentRequestTimestamps[i] >= cutoff) count += 1;
    else break;
  }
  return count;
}

function getRequestsInLastHour(): number {
  const cutoff = Date.now() - 3_600_000;
  let count = 0;
  for (let i = recentRequestTimestamps.length - 1; i >= 0; i -= 1) {
    if (recentRequestTimestamps[i] >= cutoff) count += 1;
    else break;
  }
  return count;
}

export function canServeBackgroundLcwRequest(): boolean {
  if (!initialized) return false;
  const candidates = resolveCandidateOrder();
  if (candidates.length === 0) return false;
  if (candidates[0].status === 'OFFLINE' || candidates[0].status === 'RATE LIMITED') {
    return false;
  }
  const reserveHeadroom = Math.min(12, Math.floor(runtimeConfig.maxRequestsPerMinute * 0.35));
  if (getRequestsInLastMinute() >= Math.max(1, runtimeConfig.maxRequestsPerMinute - reserveHeadroom)) {
    return false;
  }
  if (getRequestsInLastHour() >= Math.max(1, runtimeConfig.maxRequestsPerHour - 25)) {
    return false;
  }
  if (todayGlobalRequests >= Math.max(1, runtimeConfig.maxRequestsPerDay - 50)) {
    return false;
  }
  return true;
}

function appendLocalActivityLog(params: {
  eventType: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
  profileId?: number | null;
  profileName?: string | null;
  actor?: string | null;
  message: string;
  metadata?: Record<string, unknown> | null;
}): void {
  const cleanMessage = collapseOneLine(params.message, 400);
  localActivityLogs.unshift({
    id: localNextLogId++,
    eventType: params.eventType,
    severity: params.severity ?? 'info',
    profileId: params.profileId ?? null,
    profileName: params.profileName ?? null,
    actor: params.actor ?? 'system',
    message: cleanMessage,
    metadata: params.metadata ?? null,
    createdAt: new Date().toISOString(),
  });
  if (localActivityLogs.length > 80) {
    localActivityLogs.length = 80;
  }
}

export async function logControlActivity(params: {
  eventType: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
  profileId?: number | null;
  profileName?: string | null;
  actor?: string | null;
  message: string;
  metadata?: Record<string, unknown> | null;
}): Promise<void> {
  const cleanMessage = collapseOneLine(params.message, 400);
  if (!canUseSql() || !loadedFromSql) {
    appendLocalActivityLog(params);
    return;
  }
  try {
    await db.insert(lcwActivityLogs).values({
      eventType: params.eventType,
      severity: params.severity ?? 'info',
      profileId: params.profileId ?? null,
      profileName: params.profileName ?? null,
      actor: params.actor ?? 'system',
      message: cleanMessage,
      metadata: params.metadata ? JSON.stringify(params.metadata) : null,
    });
  } catch (err) {
    appendLocalActivityLog(params);
    if (isTransientPgError(err)) {
      warnTransientSql('write activity log', err);
      return;
    }
    console.warn(
      '[LCW Control] Failed to write activity log:',
      collapseOneLine(err instanceof Error ? err.message : String(err), 200),
    );
  }
}

function appendLocalUsageBucket(params: {
  profileId: number | null;
  requestsDelta?: number;
  creditsDelta?: number;
  errorDelta?: number;
  latencyMsDelta?: number;
  failoverDelta?: number;
}): void {
  const bucket = utcHourBucket();
  const key = `${bucket}:${params.profileId ?? 'global'}`;
  const existing = localUsageStats.get(key) ?? {
    bucketHour: bucket,
    profileId: params.profileId,
    requestsCount: 0,
    creditsConsumed: 0,
    errorCount: 0,
    totalLatencyMs: 0,
    failoverCount: 0,
  };
  existing.requestsCount += params.requestsDelta ?? 0;
  existing.creditsConsumed += params.creditsDelta ?? 0;
  existing.errorCount += params.errorDelta ?? 0;
  existing.totalLatencyMs += params.latencyMsDelta ?? 0;
  existing.failoverCount += params.failoverDelta ?? 0;
  localUsageStats.set(key, existing);
  if (localUsageStats.size > 96) {
    const oldestKey = localUsageStats.keys().next().value;
    if (oldestKey) localUsageStats.delete(oldestKey);
  }
}

async function recordUsageBucket(params: {
  profileId: number | null;
  requestsDelta?: number;
  creditsDelta?: number;
  errorDelta?: number;
  latencyMsDelta?: number;
  failoverDelta?: number;
}): Promise<void> {
  if (!canUseSql() || !loadedFromSql) {
    appendLocalUsageBucket(params);
    return;
  }
  try {
    const bucket = utcHourBucket();
    const existing = params.profileId
      ? await db
          .select()
          .from(lcwUsageStats)
          .where(
            and(
              eq(lcwUsageStats.bucketHour, bucket),
              eq(lcwUsageStats.profileId, params.profileId),
            ),
          )
          .limit(1)
      : [];

    if (existing.length > 0) {
      const row = existing[0];
      await db
        .update(lcwUsageStats)
        .set({
          requestsCount: row.requestsCount + (params.requestsDelta ?? 0),
          creditsConsumed: row.creditsConsumed + (params.creditsDelta ?? 0),
          errorCount: row.errorCount + (params.errorDelta ?? 0),
          totalLatencyMs: row.totalLatencyMs + (params.latencyMsDelta ?? 0),
          failoverCount: row.failoverCount + (params.failoverDelta ?? 0),
          updatedAt: new Date(),
        })
        .where(eq(lcwUsageStats.id, row.id));
    } else {
      await db.insert(lcwUsageStats).values({
        bucketHour: bucket,
        profileId: params.profileId,
        requestsCount: params.requestsDelta ?? 0,
        creditsConsumed: params.creditsDelta ?? 0,
        errorCount: params.errorDelta ?? 0,
        totalLatencyMs: params.latencyMsDelta ?? 0,
        failoverCount: params.failoverDelta ?? 0,
      });
    }
  } catch (err) {
    appendLocalUsageBucket(params);
    if (isTransientPgError(err)) {
      warnTransientSql('record usage bucket', err);
      return;
    }
    console.warn(
      '[LCW Control] Failed to record usage bucket:',
      collapseOneLine(err instanceof Error ? err.message : String(err), 200),
    );
  }
}

async function initializeFromLocalFallback(): Promise<void> {
  loadLocalFallbackStore();
  const envBootstrapKey = getDynamicApiKey('LIVECOINWATCH_API_KEY');
  if (envBootstrapKey.length >= 10 && runtimeProfiles.length > 0) {
    const envHash = hashApiKey(envBootstrapKey);
    for (const p of runtimeProfiles) {
      if (p.keyHash === envHash) {
        try {
          decryptApiKey(p.encryptedApiKey);
        } catch {
          p.encryptedApiKey = encryptApiKey(envBootstrapKey);
          if (p.status === 'INVALID') {
            p.status = p.enabled ? 'READY' : 'DISABLED';
          }
          p.lastError = null;
        }
      }
    }
  }

  if (runtimeProfiles.length === 0 && envBootstrapKey.length >= 10) {
    const probe = await probeRawKeyCredits(envBootstrapKey, 8_000).catch(
      () => null,
    );
    const today = utcDateKey();
    const limit = probe?.dailyCreditsLimit ?? 10_000;
    const remaining = probe?.dailyCreditsRemaining ?? null;
    const used =
      remaining !== null && limit !== null ? Math.max(0, limit - remaining) : 0;
    const initialStatus: ApiProfileStatus = probe?.ok
      ? remaining !== null && remaining <= 0
        ? 'EXHAUSTED'
        : remaining !== null && remaining <= runtimeConfig.dailyCreditReserve
          ? 'LOW CREDITS'
          : 'ACTIVE'
      : 'READY';
    const now = new Date();
    const created: InternalProfile = {
      id: localNextProfileId++,
      name: 'Primary LiveCoinWatch Key',
      encryptedApiKey: encryptApiKey(envBootstrapKey),
      keyHash: hashApiKey(envBootstrapKey),
      maskedKey: maskApiKey(envBootstrapKey),
      enabled: true,
      priority: 1,
      status: initialStatus,
      dailyCreditLimit: limit,
      remainingCredits: remaining,
      usedCredits: used,
      requestsToday: 0,
      usageDate: today,
      totalResponseTimeMs: probe?.ok ? probe.latencyMs : 0,
      responseCount: probe?.ok ? 1 : 0,
      lastSuccessAt: probe?.ok ? now : null,
      lastError: null,
      lastErrorAt: null,
      rateLimitedUntil: null,
      lastCheckedAt: now,
      createdAt: now,
      updatedAt: now,
    };
    runtimeProfiles = [created];
    runtimeConfig.activeProfileId = created.id;
    appendLocalActivityLog({
      eventType: 'profile_added',
      severity: 'success',
      profileId: created.id,
      profileName: created.name,
      actor: 'bootstrap',
      message: `Initialized encrypted LiveCoinWatch profile "${created.name}" in local fallback mode.`,
    });
  }

  const today = utcDateKey();
  todayGlobalDate = today;
  let totalToday = 0;
  for (const p of runtimeProfiles) {
    if (p.usageDate && p.usageDate !== today) {
      p.requestsToday = 0;
      p.usageDate = today;
      if (p.status === 'EXHAUSTED' || p.status === 'LOW CREDITS') {
        p.status = p.enabled ? 'READY' : 'DISABLED';
      }
    }
    totalToday += p.requestsToday;
  }
  todayGlobalRequests = totalToday;

  const activeValid = runtimeProfiles.find(
    (p) => p.id === runtimeConfig.activeProfileId && p.enabled,
  );
  if (!activeValid && runtimeProfiles.length > 0) {
    const candidate = pickBestEligibleProfile(null);
    if (candidate) {
      runtimeConfig.activeProfileId = candidate.id;
    }
  }

  saveLocalFallbackStore(true);
  loadedFromSql = false;
  initialized = true;
}

async function loadFromDatabase(): Promise<void> {
  if (!canUseSql()) {
    await initializeFromLocalFallback();
    return;
  }

  try {
    const schemaReady = await ensurePostgresSchema();
    if (!schemaReady) {
      warnTransientSql('schema verification');
      await initializeFromLocalFallback();
      return;
    }
    const cfgRows = await db
      .select()
      .from(lcwControlConfig)
      .where(eq(lcwControlConfig.id, 1))
      .limit(1);

    if (cfgRows.length === 0) {
      const inserted = await db
        .insert(lcwControlConfig)
        .values({
          id: 1,
          selectionMode: DEFAULT_CONTROL_CONFIG.selectionMode,
          activeProfileId: null,
          syncRunning: DEFAULT_CONTROL_CONFIG.syncRunning,
          refreshIntervalSeconds: DEFAULT_CONTROL_CONFIG.refreshIntervalSeconds,
          maxRequestsPerMinute: DEFAULT_CONTROL_CONFIG.maxRequestsPerMinute,
          maxRequestsPerHour: DEFAULT_CONTROL_CONFIG.maxRequestsPerHour,
          maxRequestsPerDay: DEFAULT_CONTROL_CONFIG.maxRequestsPerDay,
          dailyCreditReserve: DEFAULT_CONTROL_CONFIG.dailyCreditReserve,
          maxSimultaneousRequests: DEFAULT_CONTROL_CONFIG.maxSimultaneousRequests,
          requestTimeoutMs: DEFAULT_CONTROL_CONFIG.requestTimeoutMs,
          retryCount: DEFAULT_CONTROL_CONFIG.retryCount,
          retryDelayMs: DEFAULT_CONTROL_CONFIG.retryDelayMs,
          adminPreferences: '{}',
        })
        .onConflictDoNothing()
        .returning();

      const row = inserted[0];
      if (row) {
        runtimeConfig = mapConfigRow(row);
      }
    } else {
      runtimeConfig = mapConfigRow(cfgRows[0]);
    }

    const profRows = await db
      .select()
      .from(lcwApiProfiles)
      .orderBy(asc(lcwApiProfiles.priority), asc(lcwApiProfiles.id));

    runtimeProfiles = profRows.map(mapProfileRow);

    // Self-heal bootstrapped env key if key derivation changed across restarts
    const envBootstrapKey = getDynamicApiKey('LIVECOINWATCH_API_KEY');
    if (envBootstrapKey.length >= 10 && runtimeProfiles.length > 0) {
      const envHash = hashApiKey(envBootstrapKey);
      for (const p of runtimeProfiles) {
        if (p.keyHash === envHash) {
          try {
            decryptApiKey(p.encryptedApiKey);
          } catch {
            const reEncrypted = encryptApiKey(envBootstrapKey);
            p.encryptedApiKey = reEncrypted;
            if (p.status === 'INVALID') {
              p.status = p.enabled ? 'READY' : 'DISABLED';
            }
            p.lastError = null;
            await db
              .update(lcwApiProfiles)
              .set({
                encryptedApiKey: reEncrypted,
                status: p.status,
                lastError: null,
                updatedAt: new Date(),
              })
              .where(eq(lcwApiProfiles.id, p.id));
          }
        }
      }
    }

    // Bootstrap from env key ONLY on first run when zero profiles exist in PostgreSQL
    if (runtimeProfiles.length === 0 && envBootstrapKey.length >= 10) {
      const probe = await probeRawKeyCredits(envBootstrapKey, 8_000).catch(
        () => null,
      );
      const today = utcDateKey();
      const limit = probe?.dailyCreditsLimit ?? 10_000;
      const remaining = probe?.dailyCreditsRemaining ?? null;
      const used =
        remaining !== null && limit !== null ? Math.max(0, limit - remaining) : 0;
      const initialStatus: ApiProfileStatus = probe?.ok
        ? remaining !== null && remaining <= 0
          ? 'EXHAUSTED'
          : remaining !== null && remaining <= runtimeConfig.dailyCreditReserve
            ? 'LOW CREDITS'
            : 'ACTIVE'
        : 'READY';

      const [created] = await db
        .insert(lcwApiProfiles)
        .values({
          name: 'Primary LiveCoinWatch Key',
          encryptedApiKey: encryptApiKey(envBootstrapKey),
          keyHash: hashApiKey(envBootstrapKey),
          maskedKey: maskApiKey(envBootstrapKey),
          enabled: true,
          priority: 1,
          status: initialStatus,
          dailyCreditLimit: limit,
          remainingCredits: remaining,
          usedCredits: used,
          requestsToday: 0,
          usageDate: today,
          lastSuccessAt: probe?.ok ? new Date() : null,
          lastCheckedAt: new Date(),
        })
        .returning();

      if (created) {
        runtimeProfiles = [mapProfileRow(created)];
        runtimeConfig.activeProfileId = created.id;
        await db
          .update(lcwControlConfig)
          .set({ activeProfileId: created.id, updatedAt: new Date() })
          .where(eq(lcwControlConfig.id, 1));
        await logControlActivity({
          eventType: 'profile_added',
          severity: 'success',
          profileId: created.id,
          profileName: created.name,
          actor: 'bootstrap',
          message: `Initialized encrypted LiveCoinWatch profile "${created.name}" in PostgreSQL.`,
        });
      }
    }

    // Roll over daily usage counters if stored usageDate is from a previous UTC day
    const today = utcDateKey();
    todayGlobalDate = today;
    let totalToday = 0;
    for (const p of runtimeProfiles) {
      if (p.usageDate && p.usageDate !== today) {
        p.requestsToday = 0;
        p.usageDate = today;
        if (p.status === 'EXHAUSTED' || p.status === 'LOW CREDITS') {
          p.status = p.enabled ? 'READY' : 'DISABLED';
        }
        await db
          .update(lcwApiProfiles)
          .set({
            requestsToday: 0,
            usageDate: today,
            status: p.status,
            updatedAt: new Date(),
          })
          .where(eq(lcwApiProfiles.id, p.id));
      }
      totalToday += p.requestsToday;
    }
    todayGlobalRequests = totalToday;

    // Ensure active profile points to a valid enabled profile if possible
    const activeValid = runtimeProfiles.find(
      (p) => p.id === runtimeConfig.activeProfileId && p.enabled,
    );
    if (!activeValid && runtimeProfiles.length > 0) {
      const candidate = pickBestEligibleProfile(null);
      if (candidate) {
        runtimeConfig.activeProfileId = candidate.id;
        await db
          .update(lcwControlConfig)
          .set({ activeProfileId: candidate.id, updatedAt: new Date() })
          .where(eq(lcwControlConfig.id, 1));
      }
    }

    loadedFromSql = true;
    initialized = true;
  } catch (error) {
    if (isTransientPgError(error)) {
      warnTransientSql('database initialization', error);
      await initializeFromLocalFallback();
      return;
    }
    console.error('[LCW Control] Database initialization failed:', error);
    throw new Error('Failed to load API Control Center configuration.', {
      cause: error,
    });
  }
}

export async function ensureControlCenterInitialized(): Promise<void> {
  if (initialized && (loadedFromSql || !canUseSql())) return;
  if (!initPromise) {
    initPromise = loadFromDatabase().finally(() => {
      initPromise = null;
    });
  }
  await initPromise;
}

function mapConfigRow(row: typeof lcwControlConfig.$inferSelect): InternalConfig {
  return {
    selectionMode: sanitizeSelectionMode(row.selectionMode),
    activeProfileId: row.activeProfileId ?? null,
    syncRunning: Boolean(row.syncRunning),
    refreshIntervalSeconds: Math.max(5, row.refreshIntervalSeconds || 30),
    maxRequestsPerMinute: Math.max(1, row.maxRequestsPerMinute || 40),
    maxRequestsPerHour: Math.max(1, row.maxRequestsPerHour || 1200),
    maxRequestsPerDay: Math.max(1, row.maxRequestsPerDay || 9000),
    dailyCreditReserve: Math.max(0, row.dailyCreditReserve ?? 500),
    maxSimultaneousRequests: Math.max(1, row.maxSimultaneousRequests || 4),
    requestTimeoutMs: Math.max(1500, row.requestTimeoutMs || 10_000),
    retryCount: Math.max(0, row.retryCount ?? 2),
    retryDelayMs: Math.max(100, row.retryDelayMs || 1_000),
    adminPreferences: parseAdminPrefs(row.adminPreferences),
    updatedAt: row.updatedAt ?? new Date(),
  };
}

function mapProfileRow(
  row: typeof lcwApiProfiles.$inferSelect,
): InternalProfile {
  return {
    id: row.id,
    name: row.name,
    encryptedApiKey: row.encryptedApiKey,
    keyHash: row.keyHash,
    maskedKey: row.maskedKey,
    enabled: Boolean(row.enabled),
    priority: row.priority ?? 100,
    status: sanitizeStatus(row.status),
    dailyCreditLimit: row.dailyCreditLimit ?? null,
    remainingCredits: row.remainingCredits ?? null,
    usedCredits: row.usedCredits ?? 0,
    requestsToday: row.requestsToday ?? 0,
    usageDate: row.usageDate ?? '',
    totalResponseTimeMs: row.totalResponseTimeMs ?? 0,
    responseCount: row.responseCount ?? 0,
    lastSuccessAt: row.lastSuccessAt ?? null,
    lastError: row.lastError ?? null,
    lastErrorAt: row.lastErrorAt ?? null,
    rateLimitedUntil: row.rateLimitedUntil ?? null,
    lastCheckedAt: row.lastCheckedAt ?? null,
    createdAt: row.createdAt ?? new Date(),
    updatedAt: row.updatedAt ?? new Date(),
  };
}

function computeDisplayStatus(p: InternalProfile): ApiProfileStatus {
  if (!p.enabled) return 'DISABLED';
  if (p.status === 'INVALID') return 'INVALID';
  if (p.status === 'RATE LIMITED') {
    if (p.rateLimitedUntil && p.rateLimitedUntil.getTime() > Date.now()) {
      return 'RATE LIMITED';
    }
  }
  if (p.remainingCredits !== null) {
    if (p.remainingCredits <= 0) return 'EXHAUSTED';
    if (p.remainingCredits <= runtimeConfig.dailyCreditReserve) {
      return 'LOW CREDITS';
    }
  }
  if (p.status === 'OFFLINE') return 'OFFLINE';
  if (runtimeConfig.activeProfileId === p.id) return 'ACTIVE';
  return 'READY';
}

function isProfileEligibleForAuto(p: InternalProfile): boolean {
  if (!p.enabled) return false;
  if (p.status === 'INVALID' || p.status === 'EXHAUSTED') return false;
  if (
    p.status === 'RATE LIMITED' &&
    p.rateLimitedUntil &&
    p.rateLimitedUntil.getTime() > Date.now()
  ) {
    return false;
  }
  if (
    p.remainingCredits !== null &&
    p.remainingCredits <= runtimeConfig.dailyCreditReserve
  ) {
    return false;
  }
  return true;
}

function pickBestEligibleProfile(
  excludeIds: Set<number> | null,
): InternalProfile | null {
  const sorted = [...runtimeProfiles].sort(
    (a, b) => a.priority - b.priority || a.id - b.id,
  );
  // First pass: healthy non-offline profiles above reserve
  for (const p of sorted) {
    if (excludeIds?.has(p.id)) continue;
    if (p.status === 'OFFLINE') continue;
    if (isProfileEligibleForAuto(p)) return p;
  }
  // Second pass: allow OFFLINE profiles to retry if nothing else is available
  for (const p of sorted) {
    if (excludeIds?.has(p.id)) continue;
    if (!p.enabled || p.status === 'INVALID' || p.status === 'EXHAUSTED') continue;
    if (
      p.status === 'RATE LIMITED' &&
      p.rateLimitedUntil &&
      p.rateLimitedUntil.getTime() > Date.now()
    ) {
      continue;
    }
    if (
      p.remainingCredits !== null &&
      p.remainingCredits <= runtimeConfig.dailyCreditReserve
    ) {
      continue;
    }
    return p;
  }
  return null;
}

function resolveCandidateOrder(): InternalProfile[] {
  if (runtimeConfig.selectionMode === 'manual') {
    const manual = runtimeProfiles.find(
      (p) => p.id === runtimeConfig.activeProfileId && p.enabled,
    );
    return manual ? [manual] : [];
  }

  const sorted = [...runtimeProfiles].sort(
    (a, b) => a.priority - b.priority || a.id - b.id,
  );

  // In 'priority' mode, always strictly follow priority order (lowest priority number first).
  // In 'automatic' mode, keep current healthy active profile first to avoid thrashing,
  // unless a higher-priority profile is preferred or current profile is unhealthy.
  const eligible = sorted.filter((p) => isProfileEligibleForAuto(p));
  if (runtimeConfig.selectionMode === 'automatic') {
    const current = eligible.find(
      (p) => p.id === runtimeConfig.activeProfileId && p.status !== 'OFFLINE',
    );
    if (current) {
      const higherPriority = eligible.filter(
        (p) => p.priority < current.priority && p.status !== 'OFFLINE',
      );
      if (higherPriority.length > 0) {
        return [...higherPriority, current, ...eligible.filter((p) => p.id !== current.id && !higherPriority.some((h) => h.id === p.id))];
      }
      return [current, ...eligible.filter((p) => p.id !== current.id)];
    }
  }
  return eligible;
}

async function rawFetchLcw<T>(
  apiKey: string,
  endpoint: string,
  body: Record<string, unknown>,
  timeoutMs: number,
): Promise<{ data: T; latencyMs: number }> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${LCW_API_BASE}${endpoint}`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'User-Agent': 'AlarmView-LiveCoinWatch-ControlCenter/3.0',
      },
      body: JSON.stringify(body),
    });

    const latencyMs = Date.now() - started;
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new LcwHttpError(
        res.status,
        formatLcwHttpErrorMessage(res.status, txt, res.statusText),
      );
    }

    const data = (await res.json()) as T;
    return { data, latencyMs };
  } catch (err) {
    if (err instanceof LcwHttpError) throw err;
    const rawMsg =
      err instanceof Error
        ? err.name === 'AbortError'
          ? `Request timed out after ${timeoutMs}ms`
          : collapseOneLine(err.message, 180)
        : 'Network error connecting to LiveCoinWatch';
    throw new LcwHttpError(0, rawMsg);
  } finally {
    clearTimeout(timer);
  }
}

export async function probeRawKeyCredits(
  plainKey: string,
  timeoutMs = 12_000,
): Promise<{
  ok: boolean;
  dailyCreditsRemaining: number | null;
  dailyCreditsLimit: number | null;
  latencyMs: number;
  statusCode: number;
  error?: string;
}> {
  const started = Date.now();
  try {
    const { data, latencyMs } = await rawFetchLcw<{
      dailyCreditsRemaining?: number;
      dailyCreditsLimit?: number;
    }>(plainKey.trim(), '/credits', {}, timeoutMs);

    const remaining =
      typeof data.dailyCreditsRemaining === 'number' &&
      Number.isFinite(data.dailyCreditsRemaining)
        ? data.dailyCreditsRemaining
        : null;
    const limit =
      typeof data.dailyCreditsLimit === 'number' &&
      Number.isFinite(data.dailyCreditsLimit)
        ? data.dailyCreditsLimit
        : null;

    return {
      ok: true,
      dailyCreditsRemaining: remaining,
      dailyCreditsLimit: limit,
      latencyMs,
      statusCode: 200,
    };
  } catch (err) {
    const status = err instanceof LcwHttpError ? err.status : 0;
    const message =
      err instanceof Error ? err.message : 'Unable to reach LiveCoinWatch';
    return {
      ok: false,
      dailyCreditsRemaining: null,
      dailyCreditsLimit: null,
      latencyMs: Date.now() - started,
      statusCode: status,
      error: message,
    };
  }
}

async function persistProfileState(p: InternalProfile): Promise<void> {
  p.updatedAt = new Date();
  if (!canUseSql() || !loadedFromSql) {
    saveLocalFallbackStore(true);
    return;
  }
  try {
    await db
      .update(lcwApiProfiles)
      .set({
        status: p.status,
        dailyCreditLimit: p.dailyCreditLimit,
        remainingCredits: p.remainingCredits,
        usedCredits: p.usedCredits,
        requestsToday: p.requestsToday,
        usageDate: p.usageDate,
        totalResponseTimeMs: p.totalResponseTimeMs,
        responseCount: p.responseCount,
        lastSuccessAt: p.lastSuccessAt,
        lastError: p.lastError,
        lastErrorAt: p.lastErrorAt,
        rateLimitedUntil: p.rateLimitedUntil,
        lastCheckedAt: p.lastCheckedAt,
        updatedAt: p.updatedAt,
      })
      .where(eq(lcwApiProfiles.id, p.id));
  } catch (err) {
    saveLocalFallbackStore(true);
    if (isTransientPgError(err)) {
      warnTransientSql('persist profile state', err);
      return;
    }
    console.warn(
      '[LCW Control] Failed to persist profile state:',
      collapseOneLine(err instanceof Error ? err.message : String(err), 200),
    );
  }
}

async function switchActiveProfile(
  nextProfile: InternalProfile,
  reason: string,
  prevProfile: InternalProfile | null,
  isFailover: boolean,
): Promise<void> {
  if (runtimeConfig.activeProfileId === nextProfile.id) return;
  runtimeConfig.activeProfileId = nextProfile.id;
  runtimeConfig.updatedAt = new Date();
  sharedMarket.activeProfileName = nextProfile.name;

  if (prevProfile && prevProfile.status === 'ACTIVE') {
    prevProfile.status = computeDisplayStatus(prevProfile);
    await persistProfileState(prevProfile);
  }
  nextProfile.status = 'ACTIVE';
  await persistProfileState(nextProfile);

  if (!canUseSql() || !loadedFromSql) {
    saveLocalFallbackStore(true);
  } else {
    try {
      await db
        .update(lcwControlConfig)
        .set({ activeProfileId: nextProfile.id, updatedAt: new Date() })
        .where(eq(lcwControlConfig.id, 1));
    } catch (err) {
      saveLocalFallbackStore(true);
      if (isTransientPgError(err)) {
        warnTransientSql('persist active profile switch', err);
      } else {
        console.warn(
          '[LCW Control] Failed to persist active profile switch:',
          collapseOneLine(err instanceof Error ? err.message : String(err), 200),
        );
      }
    }
  }

  if (isFailover) {
    await recordUsageBucket({ profileId: nextProfile.id, failoverDelta: 1 });
    await logControlActivity({
      eventType: 'failover',
      severity: 'warning',
      profileId: nextProfile.id,
      profileName: nextProfile.name,
      actor: 'system',
      message: prevProfile
        ? `Automatic failover from "${prevProfile.name}" to "${nextProfile.name}": ${reason}`
        : `Switched active API profile to "${nextProfile.name}": ${reason}`,
      metadata: {
        fromProfileId: prevProfile?.id ?? null,
        toProfileId: nextProfile.id,
        reason,
      },
    });
  }
}

/**
 * Execute a LiveCoinWatch POST call using configured PostgreSQL profiles,
 * server-side rate/concurrency/timeout/retry enforcement, and automatic failover.
 */
export async function executeLcwRequest<T>(
  endpoint: string,
  body: Record<string, unknown>,
  options?: { bypassRateLimit?: boolean; priority?: 'critical' | 'background' },
): Promise<{ data: T; profileName: string; latencyMs: number }> {
  await ensureControlCenterInitialized();
  const isBackground = options?.priority === 'background';

  if (isBackground && !canServeBackgroundLcwRequest()) {
    throw new Error('Background enrichment deferred to preserve API rate headroom.');
  }

  if (!options?.bypassRateLimit) {
    const limitCheck = checkAndRecordGlobalLimits();
    if (!limitCheck.ok) {
      throw new Error(limitCheck.reason || 'Request rate limit exceeded.');
    }
  }

  const candidates = resolveCandidateOrder();
  if (candidates.length === 0) {
    throw new Error(
      runtimeProfiles.length === 0
        ? 'No LiveCoinWatch API profiles configured. Add an API key in Settings → API Control Center.'
        : 'All enabled LiveCoinWatch API profiles are currently exhausted, rate-limited, invalid, or paused.',
    );
  }

  await acquireConcurrencySlot();
  try {
    let lastError: Error | null = null;
    const prevActive =
      runtimeProfiles.find((p) => p.id === runtimeConfig.activeProfileId) ??
      null;

    for (let idx = 0; idx < candidates.length; idx += 1) {
      const profile = candidates[idx];
      let plainKey: string;
      try {
        plainKey = decryptApiKey(profile.encryptedApiKey);
      } catch {
        profile.status = 'INVALID';
        profile.lastError = 'Stored credential could not be decrypted.';
        profile.lastErrorAt = new Date();
        await persistProfileState(profile);
        continue;
      }

      if (profile.id !== runtimeConfig.activeProfileId) {
        const prevWasDegraded =
          prevActive !== null &&
          prevActive.id !== profile.id &&
          (prevActive.status === 'EXHAUSTED' ||
            prevActive.status === 'INVALID' ||
            prevActive.status === 'RATE LIMITED' ||
            prevActive.status === 'OFFLINE' ||
            prevActive.status === 'LOW CREDITS');
        const isFailover = idx > 0 || prevWasDegraded;
        await switchActiveProfile(
          profile,
          idx > 0
            ? lastError?.message || 'Previous profile unavailable'
            : prevWasDegraded
              ? `Previous active profile was ${prevActive?.status}`
              : 'Selected highest-priority healthy profile',
          prevActive,
          isFailover,
        );
      }

      const maxAttempts = isBackground ? 1 : Math.max(1, runtimeConfig.retryCount + 1);
      const isHeavyListEndpoint = endpoint === '/coins/list';
      const effectiveTimeoutMs = isBackground
        ? isHeavyListEndpoint
          ? Math.max(runtimeConfig.requestTimeoutMs, 16_000)
          : Math.min(runtimeConfig.requestTimeoutMs, 8_000)
        : isHeavyListEndpoint
          ? Math.max(runtimeConfig.requestTimeoutMs, 24_000)
          : Math.max(runtimeConfig.requestTimeoutMs, 14_000);
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          const { data, latencyMs } = await rawFetchLcw<T>(
            plainKey,
            endpoint,
            body,
            effectiveTimeoutMs,
          );

          const today = utcDateKey();
          if (profile.usageDate !== today) {
            profile.requestsToday = 0;
            profile.usageDate = today;
          }

          const wasDegraded =
            profile.status === 'OFFLINE' || profile.status === 'RATE LIMITED';

          profile.requestsToday += 1;
          profile.usedCredits += CREDITS_PER_REQUEST;
          if (profile.remainingCredits !== null) {
            profile.remainingCredits = Math.max(
              0,
              profile.remainingCredits - CREDITS_PER_REQUEST,
            );
          }
          profile.totalResponseTimeMs += latencyMs;
          profile.responseCount += 1;
          profile.lastSuccessAt = new Date();
          profile.lastCheckedAt = new Date();
          profile.lastError = null;
          profile.rateLimitedUntil = null;

          // Update status based on remaining credits & reserve threshold
          if (profile.remainingCredits !== null) {
            if (profile.remainingCredits <= 0) {
              profile.status = 'EXHAUSTED';
            } else if (
              profile.remainingCredits <= runtimeConfig.dailyCreditReserve
            ) {
              profile.status = 'LOW CREDITS';
            } else {
              profile.status = 'ACTIVE';
            }
          } else {
            profile.status = 'ACTIVE';
          }

          sharedMarket.activeProfileName = profile.name;
          await persistProfileState(profile);
          await recordUsageBucket({
            profileId: profile.id,
            requestsDelta: 1,
            creditsDelta: CREDITS_PER_REQUEST,
            latencyMsDelta: latencyMs,
          });

          if (wasDegraded) {
            await logControlActivity({
              eventType: 'connection_recovered',
              severity: 'success',
              profileId: profile.id,
              profileName: profile.name,
              actor: 'system',
              message: `Profile "${profile.name}" recovered and returned live data (${latencyMs}ms).`,
            });
          }

          // Proactively switch to next healthy profile if reserve threshold reached
          if (
            runtimeConfig.selectionMode !== 'manual' &&
            (profile.status === 'LOW CREDITS' || profile.status === 'EXHAUSTED')
          ) {
            const nextHealthy = pickBestEligibleProfile(new Set([profile.id]));
            if (nextHealthy) {
              await switchActiveProfile(
                nextHealthy,
                `Profile "${profile.name}" reached credit reserve (${profile.remainingCredits ?? 0} remaining ≤ ${runtimeConfig.dailyCreditReserve} reserve)`,
                profile,
                true,
              );
            }
          }

          return { data, profileName: profile.name, latencyMs };
        } catch (err) {
          const status = err instanceof LcwHttpError ? err.status : 0;
          const msg = collapseOneLine(
            err instanceof Error
              ? err.message
              : 'LiveCoinWatch request failed',
            200,
          );
          lastError = err instanceof Error ? err : new Error(msg);

          await recordUsageBucket({
            profileId: profile.id,
            errorDelta: 1,
          });

          // Non-retryable client/quota errors -> classify & fail over immediately
          if (status === 401 || status === 403) {
            profile.status = 'INVALID';
            profile.lastError = msg;
            profile.lastErrorAt = new Date();
            profile.lastCheckedAt = new Date();
            await persistProfileState(profile);
            await logControlActivity({
              eventType: 'connection_failed',
              severity: 'error',
              profileId: profile.id,
              profileName: profile.name,
              actor: 'system',
              message: `Profile "${profile.name}" rejected by LiveCoinWatch (${status}): marked INVALID.`,
            });
            break;
          }

          if (status === 429) {
            const alreadyRateLimited =
              profile.status === 'RATE LIMITED' &&
              profile.rateLimitedUntil !== null &&
              profile.rateLimitedUntil.getTime() > Date.now();
            profile.status = 'RATE LIMITED';
            profile.rateLimitedUntil = new Date(
              Date.now() + RATE_LIMIT_COOLDOWN_MS,
            );
            profile.lastError = msg;
            profile.lastErrorAt = new Date();
            profile.lastCheckedAt = new Date();
            await persistProfileState(profile);
            if (!alreadyRateLimited) {
              await logControlActivity({
                eventType: 'connection_failed',
                severity: 'warning',
                profileId: profile.id,
                profileName: profile.name,
                actor: 'system',
                message: `Profile "${profile.name}" hit rate limit (429): marked RATE LIMITED for ${Math.round(RATE_LIMIT_COOLDOWN_MS / 1000)}s.`,
              });
            }
            break;
          }

          if (status === 402) {
            profile.status = 'EXHAUSTED';
            profile.remainingCredits = 0;
            profile.lastError = msg;
            profile.lastErrorAt = new Date();
            profile.lastCheckedAt = new Date();
            await persistProfileState(profile);
            await logControlActivity({
              eventType: 'connection_failed',
              severity: 'warning',
              profileId: profile.id,
              profileName: profile.name,
              actor: 'system',
              message: `Profile "${profile.name}" credits exhausted (402): marked EXHAUSTED.`,
            });
            break;
          }

          // Transient network / 5xx error -> retry up to retryCount
          if (attempt < maxAttempts) {
            await new Promise((r) =>
              setTimeout(r, runtimeConfig.retryDelayMs),
            );
            continue;
          }

          // Non-critical background enrichment timeouts shouldn't mark a healthy primary profile OFFLINE
          if (isBackground) {
            break;
          }

          const alreadyOffline = profile.status === 'OFFLINE';
          profile.status = 'OFFLINE';
          profile.lastError = msg;
          profile.lastErrorAt = new Date();
          profile.lastCheckedAt = new Date();
          await persistProfileState(profile);
          if (!alreadyOffline) {
            await logControlActivity({
              eventType: 'connection_failed',
              severity: 'error',
              profileId: profile.id,
              profileName: profile.name,
              actor: 'system',
              message: `Profile "${profile.name}" unreachable after ${maxAttempts} attempt(s): ${msg}`,
            });
          }
        }
      }

      if (runtimeConfig.selectionMode === 'manual') {
        break;
      }
    }

    throw lastError ?? new Error('LiveCoinWatch request failed across all eligible profiles.');
  } finally {
    releaseConcurrencySlot();
  }
}

export function calculateCreditBudget(
  intervalSeconds: number,
  dailyCreditReserve = runtimeConfig.dailyCreditReserve,
  profilesList: InternalProfile[] = runtimeProfiles,
): CreditBudgetEstimate {
  const safeInterval = Math.max(1, Math.floor(intervalSeconds));
  const cyclesPerHour = 3600 / safeInterval;
  const cyclesPerDay = 86400 / safeInterval;
  const estimatedRequestsPerHour = Math.round(
    cyclesPerHour * REQUESTS_PER_SYNC_CYCLE,
  );
  const estimatedRequestsPerDay = Math.round(
    cyclesPerDay * REQUESTS_PER_SYNC_CYCLE,
  );
  const estimatedDailyCredits = Math.round(
    estimatedRequestsPerDay * CREDITS_PER_REQUEST,
  );

  // Sum authorized daily credits across all enabled non-invalid profiles
  const eligibleProfiles = profilesList.filter(
    (p) => p.enabled && p.status !== 'INVALID',
  );
  let totalDailyCreditLimit = 0;
  let availableDailyCredits = 0;

  for (const p of eligibleProfiles) {
    const limit = p.dailyCreditLimit ?? 10_000;
    totalDailyCreditLimit += limit;
    availableDailyCredits += Math.max(0, limit - dailyCreditReserve);
  }

  const estimatedRemainingCapacity =
    availableDailyCredits - estimatedDailyCredits;
  const exceedsBudget =
    eligibleProfiles.length > 0 && estimatedDailyCredits > availableDailyCredits;

  let warning: string | null = null;
  if (eligibleProfiles.length === 0) {
    warning =
      'No enabled LiveCoinWatch API profiles available to supply daily credit budget.';
  } else if (exceedsBudget) {
    const minSafeInterval = Math.ceil(
      (86400 * REQUESTS_PER_SYNC_CYCLE * CREDITS_PER_REQUEST) /
        Math.max(1, availableDailyCredits),
    );
    warning = `Unsafe interval: ${safeInterval}s consumes ~${estimatedDailyCredits.toLocaleString()} credits/day, exceeding authorized capacity of ${availableDailyCredits.toLocaleString()} credits/day (after reserve). Increase interval to at least ${minSafeInterval}s or add another authorized API profile.`;
  } else if (
    availableDailyCredits > 0 &&
    estimatedDailyCredits / availableDailyCredits >= 0.85
  ) {
    warning = `High consumption: this interval uses ${Math.round((estimatedDailyCredits / availableDailyCredits) * 100)}% of your available daily credit budget.`;
  }

  return {
    intervalSeconds: safeInterval,
    requestsPerCycle: REQUESTS_PER_SYNC_CYCLE,
    creditsPerCycle: REQUESTS_PER_SYNC_CYCLE * CREDITS_PER_REQUEST,
    estimatedRequestsPerHour,
    estimatedRequestsPerDay,
    estimatedDailyCredits,
    availableDailyCredits,
    totalDailyCreditLimit,
    dailyCreditReserve,
    estimatedRemainingCapacity,
    exceedsBudget,
    warning,
  };
}

function toProfileSummary(p: InternalProfile): LcwApiProfileSummary {
  const status = computeDisplayStatus(p);
  const usagePercent =
    p.dailyCreditLimit && p.dailyCreditLimit > 0
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((p.dailyCreditLimit - (p.remainingCredits ?? p.dailyCreditLimit)) /
                p.dailyCreditLimit) *
                1000,
            ) / 10,
          ),
        )
      : null;

  return {
    id: p.id,
    name: p.name,
    maskedKey: p.maskedKey,
    enabled: p.enabled,
    priority: p.priority,
    status,
    dailyCreditLimit: p.dailyCreditLimit,
    remainingCredits: p.remainingCredits,
    usedCredits: p.usedCredits,
    usagePercent,
    requestsToday: p.requestsToday,
    avgResponseTimeMs:
      p.responseCount > 0
        ? Math.round(p.totalResponseTimeMs / p.responseCount)
        : 0,
    lastSuccessAt: p.lastSuccessAt ? p.lastSuccessAt.toISOString() : null,
    lastError: p.lastError,
    lastErrorAt: p.lastErrorAt ? p.lastErrorAt.toISOString() : null,
    rateLimitedUntil: p.rateLimitedUntil
      ? p.rateLimitedUntil.toISOString()
      : null,
    lastCheckedAt: p.lastCheckedAt ? p.lastCheckedAt.toISOString() : null,
    isActive: runtimeConfig.activeProfileId === p.id && p.enabled,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

function toConfigData(cfg: InternalConfig): LcwControlConfigData {
  return {
    selectionMode: cfg.selectionMode,
    activeProfileId: cfg.activeProfileId,
    syncRunning: cfg.syncRunning,
    refreshIntervalSeconds: cfg.refreshIntervalSeconds,
    maxRequestsPerMinute: cfg.maxRequestsPerMinute,
    maxRequestsPerHour: cfg.maxRequestsPerHour,
    maxRequestsPerDay: cfg.maxRequestsPerDay,
    dailyCreditReserve: cfg.dailyCreditReserve,
    maxSimultaneousRequests: cfg.maxSimultaneousRequests,
    requestTimeoutMs: cfg.requestTimeoutMs,
    retryCount: cfg.retryCount,
    retryDelayMs: cfg.retryDelayMs,
    adminPreferences: cfg.adminPreferences,
    updatedAt: cfg.updatedAt.toISOString(),
  };
}

function mapLogRow(
  row: typeof lcwActivityLogs.$inferSelect,
): LcwActivityLogEntry {
  let meta: Record<string, unknown> | null = null;
  if (row.metadata) {
    try {
      meta = JSON.parse(row.metadata) as Record<string, unknown>;
    } catch {
      meta = null;
    }
  }
  const sev =
    row.severity === 'success' ||
    row.severity === 'warning' ||
    row.severity === 'error'
      ? row.severity
      : 'info';
  return {
    id: row.id,
    eventType: row.eventType,
    severity: sev,
    profileId: row.profileId ?? null,
    profileName: row.profileName ?? null,
    actor: row.actor ?? null,
    message: row.message,
    metadata: meta,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
  };
}

export async function getControlCenterSnapshot(): Promise<LcwControlCenterSnapshot> {
  await ensureControlCenterInitialized();

  const sortedProfiles = [...runtimeProfiles].sort(
    (a, b) => a.priority - b.priority || a.id - b.id,
  );
  const profileSummaries = sortedProfiles.map(toProfileSummary);

  let activityLogs: LcwActivityLogEntry[] = [];
  let statRows: Array<{
    bucketHour: string;
    requestsCount: number;
    creditsConsumed: number;
    errorCount: number;
    totalLatencyMs: number;
    failoverCount: number;
  }> = [];

  if (!canUseSql() || !loadedFromSql) {
    activityLogs = [...localActivityLogs];
    statRows = Array.from(localUsageStats.values());
  } else {
    const [logRows, dbStatRows] = await Promise.all([
      db
        .select()
        .from(lcwActivityLogs)
        .orderBy(desc(lcwActivityLogs.createdAt), desc(lcwActivityLogs.id))
        .limit(80)
        .catch((err) => {
          if (isTransientPgError(err)) warnTransientSql('read activity logs', err);
          return null;
        }),
      db
        .select()
        .from(lcwUsageStats)
        .orderBy(desc(lcwUsageStats.bucketHour))
        .limit(48)
        .catch((err) => {
          if (isTransientPgError(err)) warnTransientSql('read usage stats', err);
          return null;
        }),
    ]);
    activityLogs = logRows ? logRows.map(mapLogRow) : [...localActivityLogs];
    statRows = dbStatRows ?? Array.from(localUsageStats.values());
  }

  const failoverHistory = activityLogs
    .filter((l) => l.eventType === 'failover' || l.eventType === 'connection_recovered')
    .slice(0, 20);

  let totalRequestsToday = 0;
  let totalCreditsConsumed = 0;
  let totalCreditsRemaining = 0;
  let totalDailyCreditLimit = 0;
  let totalLatencySum = 0;
  let totalLatencyCount = 0;

  for (const p of sortedProfiles) {
    totalRequestsToday += p.requestsToday;
    totalCreditsConsumed += p.usedCredits;
    if (p.enabled && p.status !== 'INVALID') {
      if (p.remainingCredits !== null) {
        totalCreditsRemaining += p.remainingCredits;
      }
      if (p.dailyCreditLimit !== null) {
        totalDailyCreditLimit += p.dailyCreditLimit;
      }
    }
    totalLatencySum += p.totalResponseTimeMs;
    totalLatencyCount += p.responseCount;
  }

  // Aggregate hourly buckets across profiles
  const hourAgg = new Map<
    string,
    {
      bucketHour: string;
      requestsCount: number;
      creditsConsumed: number;
      errorCount: number;
      totalLatencyMs: number;
      failoverCount: number;
    }
  >();

  for (const s of statRows) {
    const cur = hourAgg.get(s.bucketHour) ?? {
      bucketHour: s.bucketHour,
      requestsCount: 0,
      creditsConsumed: 0,
      errorCount: 0,
      totalLatencyMs: 0,
      failoverCount: 0,
    };
    cur.requestsCount += s.requestsCount;
    cur.creditsConsumed += s.creditsConsumed;
    cur.errorCount += s.errorCount;
    cur.totalLatencyMs += s.totalLatencyMs;
    cur.failoverCount += s.failoverCount;
    hourAgg.set(s.bucketHour, cur);
  }

  const hourlySeries = Array.from(hourAgg.values())
    .sort((a, b) => a.bucketHour.localeCompare(b.bucketHour))
    .slice(-24)
    .map((h) => ({
      bucketHour: h.bucketHour,
      requestsCount: h.requestsCount,
      creditsConsumed: h.creditsConsumed,
      errorCount: h.errorCount,
      avgLatencyMs:
        h.requestsCount > 0 ? Math.round(h.totalLatencyMs / h.requestsCount) : 0,
      failoverCount: h.failoverCount,
    }));

  const budgetEstimate = calculateCreditBudget(
    runtimeConfig.refreshIntervalSeconds,
    runtimeConfig.dailyCreditReserve,
    sortedProfiles,
  );

  const analytics: LcwAnalyticsSummary = {
    totalRequestsToday,
    totalCreditsConsumed,
    totalCreditsRemaining,
    totalDailyCreditLimit,
    requestsPerHour: getRequestsInLastHour(),
    avgResponseTimeMs:
      totalLatencyCount > 0
        ? Math.round(totalLatencySum / totalLatencyCount)
        : 0,
    currentRefreshIntervalSeconds: runtimeConfig.refreshIntervalSeconds,
    estimatedDailyConsumption: budgetEstimate.estimatedDailyCredits,
    syncRunning: runtimeConfig.syncRunning,
    connectedStreamClients: sseClients.size,
    profileComparison: profileSummaries.map((p) => ({
      profileId: p.id,
      name: p.name,
      status: p.status,
      requestsToday: p.requestsToday,
      usedCredits: p.usedCredits,
      remainingCredits: p.remainingCredits,
      dailyCreditLimit: p.dailyCreditLimit,
      avgResponseTimeMs: p.avgResponseTimeMs,
    })),
    hourlySeries,
    failoverHistory,
  };

  const activeProf = profileSummaries.find((p) => p.isActive) ?? null;

  return {
    config: toConfigData(runtimeConfig),
    profiles: profileSummaries,
    analytics,
    budgetEstimate,
    activityLogs,
    connectedStreamClients: sseClients.size,
    lastSyncAt: sharedMarket.lastSyncAt,
    activeProfileName: activeProf?.name ?? sharedMarket.activeProfileName,
  };
}

export async function createApiProfile(
  input: {
    name: string;
    apiKey: string;
    priority?: number;
    enabled?: boolean;
  },
  actor: string,
): Promise<{ profile: LcwApiProfileSummary; probeOk: boolean; probeError?: string }> {
  await ensureControlCenterInitialized();

  const name = input.name.trim().slice(0, 64);
  const apiKey = input.apiKey.trim();
  if (!name) throw new Error('Profile name is required.');
  if (apiKey.length < 8 || apiKey.length > 256) {
    throw new Error('Please enter a valid LiveCoinWatch API key.');
  }

  const keyHash = hashApiKey(apiKey);
  if (runtimeProfiles.some((p) => p.keyHash === keyHash)) {
    throw new Error('An API profile with this exact LiveCoinWatch key already exists.');
  }

  const nextPriority =
    typeof input.priority === 'number' && Number.isFinite(input.priority)
      ? Math.max(1, Math.min(9999, Math.round(input.priority)))
      : runtimeProfiles.length > 0
        ? Math.max(...runtimeProfiles.map((p) => p.priority)) + 1
        : 1;
  const enabled = input.enabled !== false;

  const probe = await probeRawKeyCredits(apiKey, runtimeConfig.requestTimeoutMs);
  const status: ApiProfileStatus = !enabled
    ? 'DISABLED'
    : probe.ok
      ? probe.dailyCreditsRemaining !== null && probe.dailyCreditsRemaining <= 0
        ? 'EXHAUSTED'
        : probe.dailyCreditsRemaining !== null &&
            probe.dailyCreditsRemaining <= runtimeConfig.dailyCreditReserve
          ? 'LOW CREDITS'
          : 'READY'
      : probe.statusCode === 401 || probe.statusCode === 403
        ? 'INVALID'
        : probe.statusCode === 429
          ? 'RATE LIMITED'
          : 'OFFLINE';

  const used =
    probe.dailyCreditsLimit !== null && probe.dailyCreditsRemaining !== null
      ? Math.max(0, probe.dailyCreditsLimit - probe.dailyCreditsRemaining)
      : 0;

  try {
    let mapped: InternalProfile;
    const createLocalProfile = (): InternalProfile => {
      const now = new Date();
      const created: InternalProfile = {
        id: localNextProfileId++,
        name,
        encryptedApiKey: encryptApiKey(apiKey),
        keyHash,
        maskedKey: maskApiKey(apiKey),
        enabled,
        priority: nextPriority,
        status,
        dailyCreditLimit: probe.dailyCreditsLimit,
        remainingCredits: probe.dailyCreditsRemaining,
        usedCredits: used,
        requestsToday: 0,
        usageDate: utcDateKey(),
        totalResponseTimeMs: probe.ok ? probe.latencyMs : 0,
        responseCount: probe.ok ? 1 : 0,
        lastSuccessAt: probe.ok ? now : null,
        lastError: probe.ok ? null : (probe.error ?? 'Connection check failed'),
        lastErrorAt: probe.ok ? null : now,
        rateLimitedUntil: null,
        lastCheckedAt: now,
        createdAt: now,
        updatedAt: now,
      };
      runtimeProfiles.push(created);
      saveLocalFallbackStore(true);
      return created;
    };

    if (!canUseSql() || !loadedFromSql) {
      mapped = createLocalProfile();
    } else {
      try {
        const [inserted] = await db
          .insert(lcwApiProfiles)
          .values({
            name,
            encryptedApiKey: encryptApiKey(apiKey),
            keyHash,
            maskedKey: maskApiKey(apiKey),
            enabled,
            priority: nextPriority,
            status,
            dailyCreditLimit: probe.dailyCreditsLimit,
            remainingCredits: probe.dailyCreditsRemaining,
            usedCredits: used,
            requestsToday: 0,
            usageDate: utcDateKey(),
            totalResponseTimeMs: probe.ok ? probe.latencyMs : 0,
            responseCount: probe.ok ? 1 : 0,
            lastSuccessAt: probe.ok ? new Date() : null,
            lastError: probe.ok ? null : (probe.error ?? 'Connection check failed'),
            lastErrorAt: probe.ok ? null : new Date(),
            lastCheckedAt: new Date(),
          })
          .returning();

        mapped = mapProfileRow(inserted);
        runtimeProfiles.push(mapped);
      } catch (err) {
        if (isTransientPgError(err)) {
          warnTransientSql('create API profile', err);
          mapped = createLocalProfile();
        } else {
          throw err;
        }
      }
    }

    // If no active profile yet and this one is healthy, make it active
    if (!runtimeConfig.activeProfileId && enabled && probe.ok) {
      await switchActiveProfile(mapped, 'First healthy profile added', null, false);
    }

    await logControlActivity({
      eventType: 'profile_added',
      severity: probe.ok ? 'success' : 'warning',
      profileId: mapped.id,
      profileName: mapped.name,
      actor,
      message: `Added API profile "${mapped.name}" (priority #${mapped.priority}, status: ${computeDisplayStatus(mapped)}).`,
    });

    return {
      profile: toProfileSummary(mapped),
      probeOk: probe.ok,
      probeError: probe.error,
    };
  } catch (error) {
    console.error('[LCW Control] Failed to create profile:', error);
    throw new Error('Failed to save API profile to database.', { cause: error });
  }
}

export async function updateApiProfile(
  id: number,
  input: {
    name?: string;
    apiKey?: string;
    priority?: number;
    enabled?: boolean;
  },
  actor: string,
): Promise<LcwApiProfileSummary> {
  await ensureControlCenterInitialized();
  const target = runtimeProfiles.find((p) => p.id === id);
  if (!target) throw new Error('API profile not found.');

  const updates: Partial<typeof lcwApiProfiles.$inferInsert> = {
    updatedAt: new Date(),
  };

  if (typeof input.name === 'string') {
    const cleanName = input.name.trim().slice(0, 64);
    if (!cleanName) throw new Error('Profile name cannot be empty.');
    updates.name = cleanName;
    target.name = cleanName;
  }

  if (typeof input.priority === 'number' && Number.isFinite(input.priority)) {
    const prio = Math.max(1, Math.min(9999, Math.round(input.priority)));
    updates.priority = prio;
    target.priority = prio;
  }

  if (typeof input.enabled === 'boolean') {
    updates.enabled = input.enabled;
    target.enabled = input.enabled;
    if (!input.enabled) {
      target.status = 'DISABLED';
      updates.status = 'DISABLED';
    } else if (target.status === 'DISABLED') {
      target.status = 'READY';
      updates.status = 'READY';
    }
  }

  if (typeof input.apiKey === 'string' && input.apiKey.trim().length > 0) {
    const cleanKey = input.apiKey.trim();
    if (cleanKey.length < 8 || cleanKey.length > 256) {
      throw new Error('Replacement API key is invalid.');
    }
    const newHash = hashApiKey(cleanKey);
    if (runtimeProfiles.some((p) => p.id !== id && p.keyHash === newHash)) {
      throw new Error('Another profile already uses this API key.');
    }
    const encrypted = encryptApiKey(cleanKey);
    const masked = maskApiKey(cleanKey);
    updates.encryptedApiKey = encrypted;
    updates.keyHash = newHash;
    updates.maskedKey = masked;
    target.encryptedApiKey = encrypted;
    target.keyHash = newHash;
    target.maskedKey = masked;

    const probe = await probeRawKeyCredits(cleanKey, runtimeConfig.requestTimeoutMs);
    target.dailyCreditLimit = probe.dailyCreditsLimit;
    target.remainingCredits = probe.dailyCreditsRemaining;
    target.lastCheckedAt = new Date();
    updates.dailyCreditLimit = probe.dailyCreditsLimit;
    updates.remainingCredits = probe.dailyCreditsRemaining;
    updates.lastCheckedAt = target.lastCheckedAt;
    if (probe.ok) {
      target.status = target.enabled ? 'READY' : 'DISABLED';
      target.lastSuccessAt = new Date();
      target.lastError = null;
      updates.status = target.status;
      updates.lastSuccessAt = target.lastSuccessAt;
      updates.lastError = null;
    } else {
      target.status =
        probe.statusCode === 401 || probe.statusCode === 403 ? 'INVALID' : 'OFFLINE';
      target.lastError = probe.error ?? 'Test failed';
      target.lastErrorAt = new Date();
      updates.status = target.status;
      updates.lastError = target.lastError;
      updates.lastErrorAt = target.lastErrorAt;
    }
  }

  target.updatedAt = new Date();
  if (!canUseSql() || !loadedFromSql) {
    saveLocalFallbackStore(true);
  } else {
    try {
      await db
        .update(lcwApiProfiles)
        .set(updates)
        .where(eq(lcwApiProfiles.id, id));
    } catch (error) {
      if (isTransientPgError(error)) {
        warnTransientSql('update API profile', error);
        saveLocalFallbackStore(true);
      } else {
        console.error('[LCW Control] Failed to update profile:', error);
        throw new Error('Failed to update API profile.', { cause: error });
      }
    }
  }

  // If the currently active profile was disabled, switch automatically if not manual
  if (
    !target.enabled &&
    runtimeConfig.activeProfileId === target.id &&
    runtimeConfig.selectionMode !== 'manual'
  ) {
    const next = pickBestEligibleProfile(new Set([target.id]));
    if (next) {
      await switchActiveProfile(
        next,
        `Profile "${target.name}" was disabled by administrator`,
        target,
        true,
      );
    }
  }

  await logControlActivity({
    eventType: 'profile_edited',
    severity: 'info',
    profileId: target.id,
    profileName: target.name,
    actor,
    message: `Updated API profile "${target.name}" (priority #${target.priority}, enabled: ${target.enabled ? 'yes' : 'no'}).`,
  });

  return toProfileSummary(target);
}

export async function deleteApiProfile(
  id: number,
  actor: string,
): Promise<void> {
  await ensureControlCenterInitialized();
  const idx = runtimeProfiles.findIndex((p) => p.id === id);
  if (idx === -1) throw new Error('API profile not found.');
  const target = runtimeProfiles[idx];

  if (canUseSql() && loadedFromSql) {
    try {
      await db.delete(lcwApiProfiles).where(eq(lcwApiProfiles.id, id));
    } catch (error) {
      if (isTransientPgError(error)) {
        warnTransientSql('delete API profile', error);
      } else {
        console.error('[LCW Control] Failed to delete profile:', error);
        throw new Error('Failed to delete API profile.', { cause: error });
      }
    }
  }

  runtimeProfiles.splice(idx, 1);

  if (runtimeConfig.activeProfileId === id) {
    const next = pickBestEligibleProfile(null);
    runtimeConfig.activeProfileId = next?.id ?? null;
    if (canUseSql() && loadedFromSql) {
      try {
        await db
          .update(lcwControlConfig)
          .set({ activeProfileId: runtimeConfig.activeProfileId, updatedAt: new Date() })
          .where(eq(lcwControlConfig.id, 1));
      } catch (error) {
        if (isTransientPgError(error)) {
          warnTransientSql('update active profile after deletion', error);
        } else {
          console.warn('[LCW Control] Failed to update active profile after delete:', error);
        }
      }
    }
  }

  if (!canUseSql() || !loadedFromSql) {
    saveLocalFallbackStore(true);
  }

  await logControlActivity({
    eventType: 'profile_deleted',
    severity: 'warning',
    profileId: null,
    profileName: target.name,
    actor,
    message: `Deleted API profile "${target.name}" (${target.maskedKey}).`,
  });
}

export async function testApiProfileById(
  id: number,
  actor: string,
): Promise<{ profile: LcwApiProfileSummary; ok: boolean; latencyMs: number; error?: string }> {
  await ensureControlCenterInitialized();
  const profile = runtimeProfiles.find((p) => p.id === id);
  if (!profile) throw new Error('API profile not found.');

  let plainKey: string;
  try {
    plainKey = decryptApiKey(profile.encryptedApiKey);
  } catch {
    profile.status = 'INVALID';
    profile.lastError = 'Stored credential could not be decrypted.';
    profile.lastErrorAt = new Date();
    await persistProfileState(profile);
    return {
      profile: toProfileSummary(profile),
      ok: false,
      latencyMs: 0,
      error: profile.lastError,
    };
  }

  const prevStatus = profile.status;
  const probe = await probeRawKeyCredits(plainKey, runtimeConfig.requestTimeoutMs);
  profile.lastCheckedAt = new Date();

  if (probe.ok) {
    profile.dailyCreditLimit = probe.dailyCreditsLimit ?? profile.dailyCreditLimit;
    profile.remainingCredits = probe.dailyCreditsRemaining;
    if (
      profile.dailyCreditLimit !== null &&
      profile.remainingCredits !== null
    ) {
      profile.usedCredits = Math.max(
        0,
        profile.dailyCreditLimit - profile.remainingCredits,
      );
    }
    profile.totalResponseTimeMs += probe.latencyMs;
    profile.responseCount += 1;
    profile.lastSuccessAt = new Date();
    profile.lastError = null;
    profile.rateLimitedUntil = null;

    if (!profile.enabled) {
      profile.status = 'DISABLED';
    } else if (profile.remainingCredits !== null && profile.remainingCredits <= 0) {
      profile.status = 'EXHAUSTED';
    } else if (
      profile.remainingCredits !== null &&
      profile.remainingCredits <= runtimeConfig.dailyCreditReserve
    ) {
      profile.status = 'LOW CREDITS';
    } else {
      profile.status =
        runtimeConfig.activeProfileId === profile.id ? 'ACTIVE' : 'READY';
    }
  } else {
    profile.lastError = probe.error ?? 'Connection test failed';
    profile.lastErrorAt = new Date();
    if (!profile.enabled) {
      profile.status = 'DISABLED';
    } else if (probe.statusCode === 401 || probe.statusCode === 403) {
      profile.status = 'INVALID';
    } else if (probe.statusCode === 429) {
      profile.status = 'RATE LIMITED';
      profile.rateLimitedUntil = new Date(Date.now() + RATE_LIMIT_COOLDOWN_MS);
    } else if (probe.statusCode === 402) {
      profile.status = 'EXHAUSTED';
      profile.remainingCredits = 0;
    } else {
      profile.status = 'OFFLINE';
    }
  }

  await persistProfileState(profile);

  const recovered =
    probe.ok &&
    (prevStatus === 'OFFLINE' ||
      prevStatus === 'RATE LIMITED' ||
      prevStatus === 'EXHAUSTED');

  await logControlActivity({
    eventType: recovered ? 'connection_recovered' : 'profile_tested',
    severity: probe.ok ? 'success' : 'error',
    profileId: profile.id,
    profileName: profile.name,
    actor,
    message: probe.ok
      ? `Connection test passed for "${profile.name}" (${probe.latencyMs}ms · ${probe.dailyCreditsRemaining?.toLocaleString() ?? 'N/A'} / ${probe.dailyCreditsLimit?.toLocaleString() ?? 'N/A'} credits).`
      : `Connection test failed for "${profile.name}": ${probe.error ?? 'Unknown error'}`,
  });

  return {
    profile: toProfileSummary(profile),
    ok: probe.ok,
    latencyMs: probe.latencyMs,
    error: probe.error,
  };
}

export async function testAllApiProfiles(actor: string): Promise<
  Array<{ profile: LcwApiProfileSummary; ok: boolean; latencyMs: number; error?: string }>
> {
  await ensureControlCenterInitialized();
  const profilesSnapshot = [...runtimeProfiles];
  const results: Array<{
    profile: LcwApiProfileSummary;
    ok: boolean;
    latencyMs: number;
    error?: string;
  }> = [];
  const batchSize = 3;
  for (let i = 0; i < profilesSnapshot.length; i += batchSize) {
    const batch = profilesSnapshot.slice(i, i + batchSize);
    const batchResults = await Promise.all(
      batch.map((p) => testApiProfileById(p.id, actor)),
    );
    results.push(...batchResults);
  }
  return results;
}

export async function updateControlConfiguration(
  patch: Partial<{
    selectionMode: ApiSelectionMode;
    activeProfileId: number | null;
    syncRunning: boolean;
    refreshIntervalSeconds: number;
    maxRequestsPerMinute: number;
    maxRequestsPerHour: number;
    maxRequestsPerDay: number;
    dailyCreditReserve: number;
    maxSimultaneousRequests: number;
    requestTimeoutMs: number;
    retryCount: number;
    retryDelayMs: number;
    adminPreferences: Record<string, unknown>;
  }>,
  actor: string,
  options?: { skipActivityLog?: boolean },
): Promise<LcwControlConfigData> {
  await ensureControlCenterInitialized();

  const next = { ...runtimeConfig };
  const changedFields: string[] = [];

  if (patch.selectionMode !== undefined) {
    const mode = sanitizeSelectionMode(patch.selectionMode);
    if (mode !== next.selectionMode) {
      next.selectionMode = mode;
      changedFields.push(`selectionMode=${mode}`);
    }
  }

  if (patch.activeProfileId !== undefined) {
    if (patch.activeProfileId === null) {
      next.activeProfileId = null;
      changedFields.push('activeProfileId=auto');
    } else {
      const target = runtimeProfiles.find((p) => p.id === patch.activeProfileId);
      if (!target) throw new Error('Selected active API profile not found.');
      if (!target.enabled) {
        throw new Error('Cannot activate a disabled API profile. Enable it first.');
      }
      if (next.activeProfileId !== target.id) {
        next.activeProfileId = target.id;
        changedFields.push(`activeProfile=${target.name}`);
      }
    }
  }

  if (patch.dailyCreditReserve !== undefined) {
    const reserve = Math.round(Number(patch.dailyCreditReserve));
    if (!Number.isFinite(reserve) || reserve < 0 || reserve > 100_000) {
      throw new Error('Daily credit reserve must be between 0 and 100,000.');
    }
    if (reserve !== next.dailyCreditReserve) {
      next.dailyCreditReserve = reserve;
      changedFields.push(`dailyCreditReserve=${reserve}`);
    }
  }

  if (patch.refreshIntervalSeconds !== undefined) {
    const interval = Math.round(Number(patch.refreshIntervalSeconds));
    if (!Number.isFinite(interval) || interval < 5 || interval > 3600) {
      throw new Error('Refresh interval must be between 5 and 3600 seconds.');
    }
    if (interval !== next.refreshIntervalSeconds) {
      next.refreshIntervalSeconds = interval;
      changedFields.push(`refreshInterval=${interval}s`);
    }
  }

  // Enforce server-side credit budget check whenever interval OR reserve changes
  if (
    patch.refreshIntervalSeconds !== undefined ||
    patch.dailyCreditReserve !== undefined
  ) {
    const budget = calculateCreditBudget(
      next.refreshIntervalSeconds,
      next.dailyCreditReserve,
      runtimeProfiles,
    );
    if (budget.exceedsBudget) {
      throw new Error(
        budget.warning ||
          'Requested refresh interval and reserve exceed available daily LiveCoinWatch API credit budget.',
      );
    }
  }

  if (patch.maxRequestsPerMinute !== undefined) {
    const val = Math.round(Number(patch.maxRequestsPerMinute));
    if (!Number.isFinite(val) || val < 1 || val > 600) {
      throw new Error('Max requests per minute must be between 1 and 600.');
    }
    if (val !== next.maxRequestsPerMinute) {
      next.maxRequestsPerMinute = val;
      changedFields.push(`maxReqMin=${val}`);
    }
  }

  if (patch.maxRequestsPerHour !== undefined) {
    const val = Math.round(Number(patch.maxRequestsPerHour));
    if (!Number.isFinite(val) || val < 1 || val > 30_000) {
      throw new Error('Max requests per hour must be between 1 and 30,000.');
    }
    if (val !== next.maxRequestsPerHour) {
      next.maxRequestsPerHour = val;
      changedFields.push(`maxReqHour=${val}`);
    }
  }

  if (patch.maxRequestsPerDay !== undefined) {
    const val = Math.round(Number(patch.maxRequestsPerDay));
    if (!Number.isFinite(val) || val < 1 || val > 500_000) {
      throw new Error('Max requests per day must be between 1 and 500,000.');
    }
    if (val !== next.maxRequestsPerDay) {
      next.maxRequestsPerDay = val;
      changedFields.push(`maxReqDay=${val}`);
    }
  }

  if (patch.maxSimultaneousRequests !== undefined) {
    const val = Math.round(Number(patch.maxSimultaneousRequests));
    if (!Number.isFinite(val) || val < 1 || val > 20) {
      throw new Error('Max simultaneous requests must be between 1 and 20.');
    }
    if (val !== next.maxSimultaneousRequests) {
      next.maxSimultaneousRequests = val;
      changedFields.push(`maxConcurrent=${val}`);
    }
  }

  if (patch.requestTimeoutMs !== undefined) {
    const val = Math.round(Number(patch.requestTimeoutMs));
    if (!Number.isFinite(val) || val < 1500 || val > 60_000) {
      throw new Error('Request timeout must be between 1500ms and 60000ms.');
    }
    if (val !== next.requestTimeoutMs) {
      next.requestTimeoutMs = val;
      changedFields.push(`timeout=${val}ms`);
    }
  }

  if (patch.retryCount !== undefined) {
    const val = Math.round(Number(patch.retryCount));
    if (!Number.isFinite(val) || val < 0 || val > 5) {
      throw new Error('Retry count must be between 0 and 5.');
    }
    if (val !== next.retryCount) {
      next.retryCount = val;
      changedFields.push(`retries=${val}`);
    }
  }

  if (patch.retryDelayMs !== undefined) {
    const val = Math.round(Number(patch.retryDelayMs));
    if (!Number.isFinite(val) || val < 250 || val > 30_000) {
      throw new Error('Retry delay must be between 250ms and 30000ms.');
    }
    if (val !== next.retryDelayMs) {
      next.retryDelayMs = val;
      changedFields.push(`retryDelay=${val}ms`);
    }
  }

  if (patch.syncRunning !== undefined) {
    const running = Boolean(patch.syncRunning);
    if (running !== next.syncRunning) {
      next.syncRunning = running;
      changedFields.push(`syncRunning=${running}`);
    }
  }

  if (patch.adminPreferences !== undefined) {
    next.adminPreferences = {
      ...next.adminPreferences,
      ...patch.adminPreferences,
    };
  }

  next.updatedAt = new Date();

  let sqlSaved = false;
  if (canUseSql() && loadedFromSql) {
    try {
      await db
        .update(lcwControlConfig)
        .set({
          selectionMode: next.selectionMode,
          activeProfileId: next.activeProfileId,
          syncRunning: next.syncRunning,
          refreshIntervalSeconds: next.refreshIntervalSeconds,
          maxRequestsPerMinute: next.maxRequestsPerMinute,
          maxRequestsPerHour: next.maxRequestsPerHour,
          maxRequestsPerDay: next.maxRequestsPerDay,
          dailyCreditReserve: next.dailyCreditReserve,
          maxSimultaneousRequests: next.maxSimultaneousRequests,
          requestTimeoutMs: next.requestTimeoutMs,
          retryCount: next.retryCount,
          retryDelayMs: next.retryDelayMs,
          adminPreferences: JSON.stringify(next.adminPreferences),
          updatedAt: next.updatedAt,
        })
        .where(eq(lcwControlConfig.id, 1));
      sqlSaved = true;
    } catch (error) {
      if (isTransientPgError(error)) {
        warnTransientSql('persist config update', error);
      } else {
        console.error('[LCW Control] Failed to persist config update:', error);
        throw new Error('Failed to save configuration to PostgreSQL.', {
          cause: error,
        });
      }
    }
  }

  const prevInterval = runtimeConfig.refreshIntervalSeconds;
  const prevSyncRunning = runtimeConfig.syncRunning;
  const prevSelectionMode = runtimeConfig.selectionMode;
  runtimeConfig = next;
  if (!sqlSaved) {
    saveLocalFallbackStore(true);
  }

  // Apply dynamically to running scheduler without restarting server
  if (
    prevInterval !== runtimeConfig.refreshIntervalSeconds ||
    prevSyncRunning !== runtimeConfig.syncRunning
  ) {
    rescheduleBackgroundSync();
  }

  if (changedFields.length > 0 && !options?.skipActivityLog) {
    const eventType =
      patch.refreshIntervalSeconds !== undefined &&
      prevInterval !== runtimeConfig.refreshIntervalSeconds
        ? 'interval_changed'
        : patch.selectionMode !== undefined &&
            prevSelectionMode !== runtimeConfig.selectionMode
          ? 'selection_changed'
          : patch.syncRunning !== undefined &&
              prevSyncRunning !== runtimeConfig.syncRunning
            ? runtimeConfig.syncRunning
              ? 'sync_resumed'
              : 'sync_paused'
            : 'limits_changed';

    await logControlActivity({
      eventType,
      severity: 'info',
      actor,
      message: `Updated API Control Center configuration: ${changedFields.join(', ')}.`,
      metadata: { changedFields },
    });
  }

  broadcastControlEvent('config:updated', {
    syncRunning: runtimeConfig.syncRunning,
    refreshIntervalSeconds: runtimeConfig.refreshIntervalSeconds,
  });

  return toConfigData(runtimeConfig);
}

export async function resetUsageStatistics(actor: string): Promise<void> {
  await ensureControlCenterInitialized();
  const today = utcDateKey();

  let sqlResetStats = false;
  if (canUseSql() && loadedFromSql) {
    try {
      await db
        .update(lcwApiProfiles)
        .set({
          requestsToday: 0,
          usedCredits: 0,
          totalResponseTimeMs: 0,
          responseCount: 0,
          usageDate: today,
          updatedAt: new Date(),
        });
      await db.delete(lcwUsageStats);
      sqlResetStats = true;
    } catch (error) {
      if (isTransientPgError(error)) {
        warnTransientSql('reset usage stats', error);
      } else {
        console.error('[LCW Control] Failed to reset usage stats:', error);
        throw new Error('Failed to reset usage statistics.', { cause: error });
      }
    }
  }
  if (!sqlResetStats) {
    localUsageStats.clear();
  }

  for (const p of runtimeProfiles) {
    p.requestsToday = 0;
    p.usedCredits = 0;
    p.totalResponseTimeMs = 0;
    p.responseCount = 0;
    p.usageDate = today;
  }
  recentRequestTimestamps.length = 0;
  todayGlobalRequests = 0;
  if (!sqlResetStats) {
    saveLocalFallbackStore(true);
  }

  await logControlActivity({
    eventType: 'stats_reset',
    severity: 'warning',
    actor,
    message: 'Administrator reset usage counters and analytics history.',
  });
}

export async function resetControlConfiguration(
  actor: string,
): Promise<LcwControlConfigData> {
  await ensureControlCenterInitialized();
  const best = pickBestEligibleProfile(null);
  const next: InternalConfig = {
    ...DEFAULT_CONTROL_CONFIG,
    activeProfileId: best?.id ?? runtimeConfig.activeProfileId,
    updatedAt: new Date(),
  };

  let sqlResetCfg = false;
  if (canUseSql() && loadedFromSql) {
    try {
      await db
        .update(lcwControlConfig)
        .set({
          selectionMode: next.selectionMode,
          activeProfileId: next.activeProfileId,
          syncRunning: next.syncRunning,
          refreshIntervalSeconds: next.refreshIntervalSeconds,
          maxRequestsPerMinute: next.maxRequestsPerMinute,
          maxRequestsPerHour: next.maxRequestsPerHour,
          maxRequestsPerDay: next.maxRequestsPerDay,
          dailyCreditReserve: next.dailyCreditReserve,
          maxSimultaneousRequests: next.maxSimultaneousRequests,
          requestTimeoutMs: next.requestTimeoutMs,
          retryCount: next.retryCount,
          retryDelayMs: next.retryDelayMs,
          adminPreferences: '{}',
          updatedAt: next.updatedAt,
        })
        .where(eq(lcwControlConfig.id, 1));
      sqlResetCfg = true;
    } catch (error) {
      if (isTransientPgError(error)) {
        warnTransientSql('reset control config', error);
      } else {
        console.error('[LCW Control] Failed to reset control config:', error);
        throw new Error('Failed to reset API configuration.', { cause: error });
      }
    }
  }

  runtimeConfig = next;
  if (!sqlResetCfg) {
    saveLocalFallbackStore(true);
  }
  rescheduleBackgroundSync();

  await logControlActivity({
    eventType: 'config_reset',
    severity: 'warning',
    actor,
    message: 'Administrator reset scheduler and request limits to safe defaults.',
  });

  return toConfigData(runtimeConfig);
}

// --- Centralized Shared Market Collector & SSE Broadcaster ---

export function getSharedMarketSnapshot(): SharedMarketSnapshot {
  return sharedMarket;
}

export function setSharedOverview(overview: MarketOverview): void {
  sharedMarket.overview = overview;
  sharedMarket.lastSyncAt = Date.now();
}

export function setSharedCoins(
  currency: QuoteCurrency,
  payload: { coins: CoinItem[]; source: string; updatedAt: number },
): void {
  if (currency === 'BTC') {
    sharedMarket.coinsBTC = payload;
  } else {
    sharedMarket.coinsUSD = payload;
  }
  sharedMarket.lastSyncAt = Date.now();
}

export function getRuntimeControlState(): {
  syncRunning: boolean;
  refreshIntervalSeconds: number;
  activeProfileName: string | null;
  activeProfileStatus: ApiProfileStatus | null;
  hasConfiguredProfiles: boolean;
  creditsRemaining: number | null;
  dailyCreditsLimit: number | null;
  connectedClients: number;
  lastSyncAt: number | null;
} {
  const active =
    runtimeProfiles.find((p) => p.id === runtimeConfig.activeProfileId) ??
    runtimeProfiles.find((p) => p.enabled) ??
    null;

  return {
    syncRunning: runtimeConfig.syncRunning,
    refreshIntervalSeconds: runtimeConfig.refreshIntervalSeconds,
    activeProfileName: active?.name ?? sharedMarket.activeProfileName,
    activeProfileStatus: active ? computeDisplayStatus(active) : null,
    hasConfiguredProfiles: runtimeProfiles.some((p) => p.enabled),
    creditsRemaining: active?.remainingCredits ?? null,
    dailyCreditsLimit: active?.dailyCreditLimit ?? null,
    connectedClients: sseClients.size,
    lastSyncAt: sharedMarket.lastSyncAt,
  };
}

export function registerLcwSseClient(
  res: Response,
  currency: QuoteCurrency,
): () => void {
  const id = `sse_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const send = (event: string, data: unknown) => {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // Closed socket
    }
  };

  send('market:init', {
    overview: sharedMarket.overview,
    coins:
      currency === 'BTC'
        ? (sharedMarket.coinsBTC?.coins ?? null)
        : (sharedMarket.coinsUSD?.coins ?? null),
    currency,
    syncRunning: runtimeConfig.syncRunning,
    refreshIntervalSeconds: runtimeConfig.refreshIntervalSeconds,
    lastSyncAt: sharedMarket.lastSyncAt,
    connectedClients: sseClients.size + 1,
  });

  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    } catch {
      // Closed socket
    }
  }, 25_000);

  sseClients.set(id, { id, res, currency, heartbeat });

  return () => {
    const client = sseClients.get(id);
    if (client) {
      clearInterval(client.heartbeat);
      sseClients.delete(id);
    }
  };
}

export function broadcastMarketUpdate(): void {
  for (const client of sseClients.values()) {
    const coinsPayload =
      client.currency === 'BTC'
        ? sharedMarket.coinsBTC?.coins
        : sharedMarket.coinsUSD?.coins;
    try {
      client.res.write(
        `event: market:update\ndata: ${JSON.stringify({
          overview: sharedMarket.overview,
          coins: coinsPayload ?? null,
          currency: client.currency,
          syncRunning: runtimeConfig.syncRunning,
          refreshIntervalSeconds: runtimeConfig.refreshIntervalSeconds,
          lastSyncAt: sharedMarket.lastSyncAt,
          connectedClients: sseClients.size,
        })}\n\n`,
      );
    } catch {
      clearInterval(client.heartbeat);
      sseClients.delete(client.id);
    }
  }
}

function broadcastControlEvent(event: string, payload: unknown): void {
  for (const client of sseClients.values()) {
    try {
      client.res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      clearInterval(client.heartbeat);
      sseClients.delete(client.id);
    }
  }
}

async function runPeriodicRecoveryCheck(): Promise<void> {
  const now = Date.now();
  if (now - lastRecoveryCheckAt < RECOVERY_CHECK_INTERVAL_MS) return;
  lastRecoveryCheckAt = now;

  for (const p of runtimeProfiles) {
    if (!p.enabled) continue;
    const rateLimitExpired =
      p.status === 'RATE LIMITED' &&
      (!p.rateLimitedUntil || p.rateLimitedUntil.getTime() <= now);
    const shouldCheckOffline = p.status === 'OFFLINE';

    if (rateLimitExpired || shouldCheckOffline) {
      await testApiProfileById(p.id, 'recovery-monitor').catch(() => null);
    }
  }
}

function hasRunnableLcwProfile(): boolean {
  const candidates = resolveCandidateOrder();
  if (runtimeConfig.selectionMode === 'manual') {
    return candidates.some((p) => {
      if (!p.enabled) return false;
      if (p.status === 'INVALID' || p.status === 'EXHAUSTED' || p.status === 'DISABLED') {
        return false;
      }
      if (
        p.status === 'RATE LIMITED' &&
        p.rateLimitedUntil &&
        p.rateLimitedUntil.getTime() > Date.now()
      ) {
        return false;
      }
      return true;
    });
  }
  return candidates.length > 0;
}

function getUnavailableSyncBackoffMs(): number {
  const baseMs = Math.max(5, runtimeConfig.refreshIntervalSeconds) * 1000;
  const now = Date.now();
  const enabled = runtimeProfiles.filter((p) => p.enabled);
  if (enabled.length === 0) return Math.max(baseMs, 300_000);

  let soonestRateLimitMs = Infinity;
  let hasOffline = false;
  for (const p of enabled) {
    if (p.status === 'RATE LIMITED' && p.rateLimitedUntil) {
      const wait = p.rateLimitedUntil.getTime() - now;
      if (wait > 0 && wait < soonestRateLimitMs) {
        soonestRateLimitMs = wait;
      }
    } else if (p.status === 'OFFLINE') {
      hasOffline = true;
    }
  }
  if (Number.isFinite(soonestRateLimitMs)) {
    return Math.min(300_000, Math.max(baseMs, soonestRateLimitMs + 1000));
  }
  if (hasOffline) {
    return Math.max(baseMs, 60_000);
  }
  return Math.max(baseMs, 300_000);
}

async function runSyncCycle(force: boolean): Promise<void> {
  if (syncInFlight || !syncCollectorFn) return;
  syncInFlight = true;
  try {
    await ensureControlCenterInitialized();
    if (!runtimeConfig.syncRunning && !force) return;
    if (!runtimeProfiles.some((p) => p.enabled)) return;

    await runPeriodicRecoveryCheck();
    if (!force && !hasRunnableLcwProfile()) {
      if (!hasLoggedNoRunnableWarning) {
        hasLoggedNoRunnableWarning = true;
        console.warn(
          '[LCW Collector] Pausing automatic sync cycles: all enabled LiveCoinWatch API profiles are currently invalid, exhausted, or rate-limited.',
        );
      }
      return;
    }

    hasLoggedNoRunnableWarning = false;
    await syncCollectorFn(force);
    broadcastMarketUpdate();
  } catch (err) {
    const cleanErr = collapseOneLine(
      err instanceof Error ? err.message : String(err),
      200,
    );
    console.warn('[LCW Collector] Sync cycle warning:', cleanErr);
  } finally {
    syncInFlight = false;
  }
}

export function rescheduleBackgroundSync(): void {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (!runtimeConfig.syncRunning || !syncCollectorFn) return;

  const intervalMs = hasRunnableLcwProfile()
    ? Math.max(5, runtimeConfig.refreshIntervalSeconds) * 1000
    : getUnavailableSyncBackoffMs();
  syncTimer = setTimeout(async () => {
    await runSyncCycle(false);
    if (runtimeConfig.syncRunning) {
      rescheduleBackgroundSync();
    }
  }, intervalMs);
}

export function registerCentralMarketCollector(
  collectorFn: (force: boolean) => Promise<void>,
): void {
  syncCollectorFn = collectorFn;
  // Delay initial boot sync slightly so server finishes listening first (no eager startup DB probe)
  if (!syncTimer) {
    syncTimer = setTimeout(async () => {
      try {
        await ensureControlCenterInitialized();
        if (runtimeConfig.syncRunning) {
          await runSyncCycle(false);
          rescheduleBackgroundSync();
        }
      } catch (err) {
        const cleanErr = collapseOneLine(
          err instanceof Error ? err.message : String(err),
          200,
        );
        console.warn('[LCW Collector] Deferred startup sync skipped:', cleanErr);
      }
    }, 2_500);
  }
}

export async function controlSyncAction(
  action: 'start' | 'pause' | 'resume' | 'force_refresh',
  actor: string,
): Promise<LcwControlCenterSnapshot> {
  await ensureControlCenterInitialized();

  if (action === 'pause') {
    await updateControlConfiguration({ syncRunning: false }, actor, {
      skipActivityLog: true,
    });
    await logControlActivity({
      eventType: 'sync_paused',
      severity: 'warning',
      actor,
      message: 'Administrator paused centralized LiveCoinWatch market synchronization.',
    });
  } else if (action === 'start' || action === 'resume') {
    await updateControlConfiguration({ syncRunning: true }, actor, {
      skipActivityLog: true,
    });
    await logControlActivity({
      eventType: action === 'start' ? 'sync_started' : 'sync_resumed',
      severity: 'success',
      actor,
      message: `Administrator ${action === 'start' ? 'started' : 'resumed'} centralized LiveCoinWatch synchronization (${runtimeConfig.refreshIntervalSeconds}s interval).`,
    });
    await runSyncCycle(true);
    rescheduleBackgroundSync();
  } else if (action === 'force_refresh') {
    await logControlActivity({
      eventType: 'force_refresh',
      severity: 'info',
      actor,
      message: 'Administrator triggered an immediate shared market data refresh.',
    });
    await runSyncCycle(true);
  }

  return getControlCenterSnapshot();
}

/**
 * Applies a LiveCoinWatch API key saved via Admin Settings (admin-config.json)
 * immediately at runtime without restarting Node.js.
 */
export async function syncDynamicLcwApiKey(
  plainKey: string,
  actor: string,
): Promise<{ ok: boolean; synced: boolean; error?: string }> {
  const cleanKey = plainKey.trim();
  if (cleanKey.length < 8) {
    return { ok: true, synced: false };
  }
  try {
    await ensureControlCenterInitialized();
    const keyHash = hashApiKey(cleanKey);
    const existing = runtimeProfiles.find((p) => p.keyHash === keyHash);
    if (existing) {
      if (!existing.enabled) {
        await updateApiProfile(existing.id, { enabled: true }, actor);
      }
      await switchActiveProfile(
        existing,
        'Selected from Admin Settings dynamic config',
        null,
        false,
      );
      return { ok: true, synced: true };
    }

    const adminManaged = runtimeProfiles.find(
      (p) => p.name === 'Admin Settings LCW Key',
    );
    if (adminManaged) {
      await updateApiProfile(
        adminManaged.id,
        { apiKey: cleanKey, enabled: true, priority: 1 },
        actor,
      );
      await switchActiveProfile(
        adminManaged,
        'Updated API key from Admin Settings',
        null,
        false,
      );
      return { ok: true, synced: true };
    }

    const created = await createApiProfile(
      {
        name: 'Admin Settings LCW Key',
        apiKey: cleanKey,
        priority: 1,
        enabled: true,
      },
      actor,
    );
    const createdInternal = runtimeProfiles.find(
      (p) => p.id === created.profile.id,
    );
    if (createdInternal) {
      await switchActiveProfile(
        createdInternal,
        'Added API key from Admin Settings',
        null,
        false,
      );
    }
    return { ok: created.probeOk, synced: true, error: created.probeError };
  } catch (err) {
    return {
      ok: false,
      synced: false,
      error: err instanceof Error ? err.message : 'Failed to sync LCW key',
    };
  }
}

