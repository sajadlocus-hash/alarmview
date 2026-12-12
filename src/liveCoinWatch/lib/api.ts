import type {
  ApiSelectionMode,
  ApiStatusInfo,
  ChartTimeframe,
  CoinHistoryPoint,
  CoinItem,
  CoinSingleDetail,
  CreditBudgetEstimate,
  CustomCoinGroup,
  LcwApiProfileSummary,
  LcwControlCenterSnapshot,
  LcwControlConfigData,
  MarketOverview,
  QuoteCurrency,
  SpotChanges,
  UserPreferences,
  WorkspaceLayoutSnapshot,
} from '../shared/types.ts';

export interface TelegramUserSummary {
  id: string | number;
  first_name?: string;
  username?: string;
}

type AuthHeaderProvider = (extra?: Record<string, string>) => Record<string, string>;

let authHeaderProvider: AuthHeaderProvider = (extra = {}) => ({
  'X-Requested-With': 'XMLHttpRequest',
  ...extra,
});

// In-memory Firebase ID token (never stored in localStorage)
let firebaseIdToken: string | null = null;

export function setLcwAuthHeadersProvider(provider: AuthHeaderProvider): void {
  authHeaderProvider = provider;
}

export function setLcwFirebaseIdToken(token: string | null): void {
  firebaseIdToken = token;
}

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const extra: Record<string, string> = init?.body
    ? { 'Content-Type': 'application/json' }
    : {};
  if (firebaseIdToken) {
    extra['X-Firebase-Token'] = firebaseIdToken;
  }
  const baseHeaders = authHeaderProvider(extra);
  const res = await fetch(url, {
    cache: 'no-store',
    ...init,
    headers: {
      ...baseHeaders,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchApiStatus(): Promise<ApiStatusInfo> {
  return apiJson<ApiStatusInfo>('/api/lcw/status');
}

export async function fetchMarketOverview(force = false): Promise<MarketOverview> {
  const qs = force ? '?force=1' : '';
  return apiJson<MarketOverview>(`/api/lcw/overview${qs}`);
}

export async function fetchCoinsList(opts: {
  currency: QuoteCurrency;
  limit?: number;
  btcVolume?: boolean;
  force?: boolean;
}): Promise<{ coins: CoinItem[]; source: string; updatedAt: number }> {
  const params = new URLSearchParams();
  params.set('currency', opts.currency);
  if (opts.limit) params.set('limit', String(opts.limit));
  if (opts.btcVolume) params.set('btcVolume', '1');
  if (opts.force) params.set('force', '1');
  return apiJson<{ coins: CoinItem[]; source: string; updatedAt: number }>(
    `/api/lcw/coins?${params.toString()}`,
  );
}

export async function fetchCoinDetail(
  code: string,
  force = false,
  currency: QuoteCurrency = 'USD',
): Promise<CoinSingleDetail> {
  const params = new URLSearchParams();
  params.set('currency', currency);
  if (force) params.set('force', '1');
  return apiJson<CoinSingleDetail>(
    `/api/lcw/coins/${encodeURIComponent(code)}?${params.toString()}`,
  );
}

export async function fetchCoinHistory(
  code: string,
  timeframe: ChartTimeframe,
  force = false,
  currency: QuoteCurrency = 'USD',
): Promise<{ history: CoinHistoryPoint[]; source: string; spotChanges?: SpotChanges }> {
  const params = new URLSearchParams();
  params.set('timeframe', timeframe);
  params.set('currency', currency);
  if (force) params.set('force', '1');
  return apiJson<{ history: CoinHistoryPoint[]; source: string; spotChanges?: SpotChanges }>(
    `/api/lcw/coins/${encodeURIComponent(code)}/history?${params.toString()}`,
  );
}

export async function fetchSparklines(
  codes: string[],
  currency: QuoteCurrency,
): Promise<Record<string, number[]>> {
  const res = await apiJson<{ sparklines: Record<string, number[]> }>(
    '/api/lcw/sparklines',
    {
      method: 'POST',
      body: JSON.stringify({ codes, currency }),
    },
  );
  return res.sparklines ?? {};
}

export async function fetchLiquidityBatch(
  codes: string[],
  currency: QuoteCurrency,
): Promise<Record<string, number | null>> {
  const res = await apiJson<{ liquidity: Record<string, number | null> }>(
    '/api/lcw/liquidity',
    {
      method: 'POST',
      body: JSON.stringify({ codes, currency }),
    },
  );
  return res.liquidity ?? {};
}

export async function fetchWorkspace(): Promise<{
  workspace: UserPreferences;
  telegramUser: TelegramUserSummary | null;
}> {
  return apiJson<{
    workspace: UserPreferences;
    telegramUser: TelegramUserSummary | null;
  }>('/api/lcw/workspace');
}

export async function updateWorkspace(
  patch: Partial<UserPreferences>,
): Promise<UserPreferences> {
  const res = await apiJson<{ workspace: UserPreferences }>('/api/lcw/workspace', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
  return res.workspace;
}

export async function resetWorkspaceApi(
  mode: 'filters' | 'full',
): Promise<UserPreferences> {
  const res = await apiJson<{ workspace: UserPreferences }>(
    '/api/lcw/workspace/reset',
    {
      method: 'POST',
      body: JSON.stringify({ mode }),
    },
  );
  return res.workspace;
}

export async function saveCustomGroup(
  group: Partial<CustomCoinGroup> & { name: string },
): Promise<{ workspace: UserPreferences }> {
  return apiJson<{ workspace: UserPreferences }>('/api/lcw/workspace/groups', {
    method: 'POST',
    body: JSON.stringify(group),
  });
}

export async function deleteCustomGroup(
  groupId: string,
): Promise<{ workspace: UserPreferences }> {
  return apiJson<{ workspace: UserPreferences }>(
    `/api/lcw/workspace/groups/${encodeURIComponent(groupId)}`,
    {
      method: 'DELETE',
    },
  );
}

export async function saveWorkspaceLayout(
  name: string,
  config: WorkspaceLayoutSnapshot,
): Promise<{ workspace: UserPreferences }> {
  return apiJson<{ workspace: UserPreferences }>('/api/lcw/workspace/layouts', {
    method: 'POST',
    body: JSON.stringify({ name, config }),
  });
}

export async function restoreWorkspaceLayout(
  layoutId: string,
): Promise<UserPreferences> {
  const res = await apiJson<{ workspace: UserPreferences }>(
    `/api/lcw/workspace/layouts/${encodeURIComponent(layoutId)}/restore`,
    {
      method: 'POST',
    },
  );
  return res.workspace;
}

export async function deleteWorkspaceLayout(
  layoutId: string,
): Promise<UserPreferences> {
  const res = await apiJson<{ workspace: UserPreferences }>(
    `/api/lcw/workspace/layouts/${encodeURIComponent(layoutId)}`,
    {
      method: 'DELETE',
    },
  );
  return res.workspace;
}

// --- API Control Center Admin API Client ---

export async function checkAdminAccess(): Promise<{
  isAdmin: boolean;
  actor: string | null;
  method: 'telegram' | 'firebase' | null;
  email: string | null;
}> {
  return apiJson('/api/lcw/admin/access');
}

export async function fetchControlCenterSnapshot(): Promise<LcwControlCenterSnapshot> {
  return apiJson<LcwControlCenterSnapshot>('/api/lcw/admin/control-center');
}

export async function testRawLcwApiKey(apiKey: string): Promise<{
  ok: boolean;
  dailyCreditsRemaining: number | null;
  dailyCreditsLimit: number | null;
  latencyMs: number;
  statusCode: number;
  error?: string;
}> {
  return apiJson('/api/lcw/admin/profiles/test-raw', {
    method: 'POST',
    body: JSON.stringify({ apiKey }),
  });
}

export async function createLcwApiProfile(input: {
  name: string;
  apiKey: string;
  priority?: number;
  enabled?: boolean;
}): Promise<{
  profile: LcwApiProfileSummary;
  probeOk: boolean;
  probeError?: string;
  snapshot: LcwControlCenterSnapshot;
}> {
  return apiJson('/api/lcw/admin/profiles', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateLcwApiProfile(
  id: number,
  input: {
    name?: string;
    apiKey?: string;
    priority?: number;
    enabled?: boolean;
  },
): Promise<{
  profile: LcwApiProfileSummary;
  snapshot: LcwControlCenterSnapshot;
}> {
  return apiJson(`/api/lcw/admin/profiles/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function deleteLcwApiProfile(
  id: number,
): Promise<{ ok: boolean; snapshot: LcwControlCenterSnapshot }> {
  return apiJson(`/api/lcw/admin/profiles/${id}`, {
    method: 'DELETE',
  });
}

export async function testLcwApiProfile(id: number): Promise<{
  profile: LcwApiProfileSummary;
  ok: boolean;
  latencyMs: number;
  error?: string;
  snapshot: LcwControlCenterSnapshot;
}> {
  return apiJson(`/api/lcw/admin/profiles/${id}/test`, {
    method: 'POST',
  });
}

export async function testAllLcwApiProfiles(): Promise<{
  results: Array<{
    profile: LcwApiProfileSummary;
    ok: boolean;
    latencyMs: number;
    error?: string;
  }>;
  snapshot: LcwControlCenterSnapshot;
}> {
  return apiJson('/api/lcw/admin/profiles/test-all', {
    method: 'POST',
  });
}

export async function fetchBudgetEstimate(
  intervalSeconds: number,
  dailyCreditReserve?: number,
): Promise<CreditBudgetEstimate> {
  return apiJson<CreditBudgetEstimate>('/api/lcw/admin/budget-estimate', {
    method: 'POST',
    body: JSON.stringify({ intervalSeconds, dailyCreditReserve }),
  });
}

export async function updateLcwControlConfig(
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
): Promise<{
  config: LcwControlConfigData;
  snapshot: LcwControlCenterSnapshot;
}> {
  return apiJson('/api/lcw/admin/config', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function runLcwSyncAction(
  action: 'start' | 'pause' | 'resume' | 'force_refresh',
): Promise<{ ok: boolean; snapshot: LcwControlCenterSnapshot }> {
  return apiJson(`/api/lcw/admin/sync/${action}`, {
    method: 'POST',
  });
}

export async function resetLcwUsageStats(): Promise<{
  ok: boolean;
  snapshot: LcwControlCenterSnapshot;
}> {
  return apiJson('/api/lcw/admin/reset-stats', {
    method: 'POST',
  });
}

export async function resetLcwControlConfig(): Promise<{
  ok: boolean;
  snapshot: LcwControlCenterSnapshot;
}> {
  return apiJson('/api/lcw/admin/reset-config', {
    method: 'POST',
  });
}
