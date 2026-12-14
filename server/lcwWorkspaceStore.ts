import fs from 'node:fs';
import path from 'node:path';
import { syncKvToPostgres } from '../src/db/index.ts';
import {
  ALL_OVERVIEW_METRICS,
  ALL_TABLE_COLUMNS,
  APP_CATEGORIES,
  DEFAULT_DASHBOARD_CONFIG,
  DEFAULT_PREFERENCES,
  DEFAULT_TREND_FILTER,
  DEFAULT_VISIBLE_COLUMNS,
  type AppCategory,
  type BtcVolumeFilterConfig,
  type ChartTimeframe,
  type CustomCoinGroup,
  type DashboardConfig,
  type FilterRule,
  type ListingAgeFilter,
  type OverviewMetricKey,
  type PriceAlert,
  type QuoteCurrency,
  type SavedFilterPreset,
  type SavedWorkspaceLayout,
  type SortKey,
  type SortOrder,
  type TableColumnKey,
  type TrendFilterConfig,
  type UserPreferences,
  type ViewLayout,
  type WorkspaceLayoutSnapshot,
} from '../src/liveCoinWatch/shared/types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const WORKSPACE_FILE = path.join(DATA_DIR, 'lcw-workspaces.json');

const VALID_CATEGORIES = new Set<string>(APP_CATEGORIES);
const VALID_COLUMNS = new Set<string>(ALL_TABLE_COLUMNS.map((c) => c.key));
const VALID_OVERVIEW = new Set<string>(ALL_OVERVIEW_METRICS.map((m) => m.key));
const VALID_TIMEFRAMES = new Set<string>(['5m', '15m', '1h', '4h', '1d', '7d', '30d', '90d', '1y']);
const VALID_TREND_TIMEFRAMES = new Set<string>(['1h', '24h', '7d', '30d', '90d', '1y']);
const VALID_SORT_KEYS = new Set<string>([
  'rank',
  'name',
  'code',
  'rate',
  'cap',
  'volume',
  'liquidity',
  'allTimeHighUSD',
  'delta1h',
  'delta24h',
  'delta7d',
  'delta30d',
  'delta90d',
  'delta1y',
]);
const VALID_FILTER_METRICS = new Set<string>([
  'price',
  'cap',
  'volume',
  'volumeBtc',
  'liquidity',
  'ath',
  'age',
  'delta1h',
  'delta24h',
  'delta7d',
  'delta30d',
  'delta90d',
  'delta1y',
]);

let storeCache: Record<string, UserPreferences> | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persistChain: Promise<void> = Promise.resolve();
let persistRevision = 0;

function ensureStoreLoaded(): Record<string, UserPreferences> {
  if (storeCache) return storeCache;
  try {
    if (fs.existsSync(WORKSPACE_FILE)) {
      const raw = fs.readFileSync(WORKSPACE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, Partial<UserPreferences>>;
      storeCache = {};
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          storeCache[k] = mergeWorkspaceDefaults(v);
        }
      }
      return storeCache;
    }
  } catch (err) {
    console.warn('[LCW Workspace] Failed reading store, starting fresh:', err);
  }
  storeCache = {};
  return storeCache;
}

async function writeStoreAsync(): Promise<void> {
  if (!storeCache) return;
  const serialized = JSON.stringify(storeCache);
  await fs.promises.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${WORKSPACE_FILE}.${process.pid}.${Date.now()}.tmp`;
  await fs.promises.writeFile(tmp, serialized, 'utf-8');
  await fs.promises.rename(tmp, WORKSPACE_FILE);
  void syncKvToPostgres('lcw:workspaces', serialized);
}

function persistStore(): void {
  if (!storeCache) return;
  persistRevision += 1;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const revAtStart = persistRevision;
    persistChain = persistChain
      .then(() => writeStoreAsync())
      .catch((err) => {
        console.error('[LCW Workspace] Failed writing store:', err);
      })
      .finally(() => {
        if (persistRevision !== revAtStart && !persistTimer) {
          persistStore();
        }
      });
  }, 120);
}

function cloneDefaultPreferences(): UserPreferences {
  return {
    ...DEFAULT_PREFERENCES,
    favorites: [],
    activeRules: [],
    savedPresets: [],
    btcVolumeFilter: { ...DEFAULT_PREFERENCES.btcVolumeFilter },
    trendFilter: { ...DEFAULT_TREND_FILTER },
    priceAlerts: [],
    customGroups: [],
    savedLayouts: [],
    visibleColumns: [...DEFAULT_VISIBLE_COLUMNS],
    dashboardConfig: {
      ...DEFAULT_DASHBOARD_CONFIG,
      overviewMetrics: [...DEFAULT_DASHBOARD_CONFIG.overviewMetrics],
    },
    updatedAt: Date.now(),
  };
}

function sanitizeStringArray(raw: unknown, maxLen = 200): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const up = item.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (!up || up.length > 20 || seen.has(up)) continue;
    seen.add(up);
    out.push(up);
    if (out.length >= maxLen) break;
  }
  return out;
}

function sanitizeRules(raw: unknown): FilterRule[] {
  if (!Array.isArray(raw)) return [];
  const out: FilterRule[] = [];
  for (const item of raw.slice(0, 20)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<FilterRule>;
    if (!obj.metric || !VALID_FILTER_METRICS.has(obj.metric)) continue;
    const condition = obj.condition === 'lte' ? 'lte' : 'gte';
    const value = typeof obj.value === 'string' ? obj.value.slice(0, 32) : '';
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 64)
        : `rule_${Date.now()}_${out.length}`;
    out.push({ id, metric: obj.metric, condition, value });
  }
  return out;
}

function sanitizeListingAgeFilter(raw: unknown): ListingAgeFilter {
  if (raw === 'new90' || raw === 'new30') return raw;
  return 'all';
}

function sanitizeTrendFilter(raw: unknown): TrendFilterConfig {
  const def = { ...DEFAULT_TREND_FILTER };
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Partial<TrendFilterConfig>;
  const direction =
    obj.direction === 'bullish' || obj.direction === 'bearish' ? obj.direction : 'all';
  const timeframe =
    typeof obj.timeframe === 'string' && VALID_TREND_TIMEFRAMES.has(obj.timeframe)
      ? (obj.timeframe as TrendFilterConfig['timeframe'])
      : '24h';
  const pairScope = obj.pairScope === 'btc' ? 'btc' : 'quote';
  return { direction, timeframe, pairScope };
}

function sanitizeBtcVolumeFilter(raw: unknown): BtcVolumeFilterConfig {
  const def = { ...DEFAULT_PREFERENCES.btcVolumeFilter };
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Partial<BtcVolumeFilterConfig>;
  const timeframe =
    obj.timeframe === '1h' || obj.timeframe === '4h' || obj.timeframe === '24h'
      ? obj.timeframe
      : '24h';
  return {
    enabled: Boolean(obj.enabled),
    timeframe,
    min: typeof obj.min === 'string' ? obj.min.slice(0, 32) : '',
    max: typeof obj.max === 'string' ? obj.max.slice(0, 32) : '',
  };
}

function sanitizePresets(raw: unknown): SavedFilterPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedFilterPreset[] = [];
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<SavedFilterPreset>;
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
    if (!name) continue;
    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : `preset_${Date.now()}_${out.length}`,
      name,
      excludeStablecoins: true,
      rules: sanitizeRules(obj.rules),
      btcVolumeFilter: sanitizeBtcVolumeFilter(obj.btcVolumeFilter),
      trendFilter: obj.trendFilter ? sanitizeTrendFilter(obj.trendFilter) : undefined,
      listingAgeFilter: obj.listingAgeFilter
        ? sanitizeListingAgeFilter(obj.listingAgeFilter)
        : undefined,
      createdAt:
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
          ? obj.createdAt
          : Date.now(),
    });
  }
  return out;
}

function sanitizeAlerts(raw: unknown): PriceAlert[] {
  if (!Array.isArray(raw)) return [];
  const out: PriceAlert[] = [];
  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<PriceAlert>;
    const code =
      typeof obj.code === 'string'
        ? obj.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
        : '';
    const targetPrice = Number(obj.targetPrice);
    if (!code || !Number.isFinite(targetPrice) || targetPrice <= 0) continue;
    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : `alert_${Date.now()}_${out.length}`,
      code,
      targetPrice,
      currency: obj.currency === 'BTC' ? 'BTC' : 'USD',
      condition: obj.condition === 'below' ? 'below' : 'above',
      createdAt:
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
          ? obj.createdAt
          : Date.now(),
    });
  }
  return out;
}

function sanitizeColumns(raw: unknown): TableColumnKey[] {
  if (!Array.isArray(raw)) return [...DEFAULT_VISIBLE_COLUMNS];
  const filtered = raw.filter(
    (c): c is TableColumnKey => typeof c === 'string' && VALID_COLUMNS.has(c),
  );
  const dedup = Array.from(new Set(filtered));
  return dedup.length >= 2 ? dedup : [...DEFAULT_VISIBLE_COLUMNS];
}

function sanitizeDashboardConfig(raw: unknown): DashboardConfig {
  const def = {
    ...DEFAULT_DASHBOARD_CONFIG,
    overviewMetrics: [...DEFAULT_DASHBOARD_CONFIG.overviewMetrics],
  };
  if (!raw || typeof raw !== 'object') return def;
  const obj = raw as Partial<DashboardConfig>;
  const metrics = Array.isArray(obj.overviewMetrics)
    ? Array.from(
        new Set(
          obj.overviewMetrics.filter(
            (m): m is OverviewMetricKey =>
              typeof m === 'string' && VALID_OVERVIEW.has(m),
          ),
        ),
      )
    : def.overviewMetrics;
  return {
    showOverviewStrip:
      typeof obj.showOverviewStrip === 'boolean'
        ? obj.showOverviewStrip
        : def.showOverviewStrip,
    overviewMetrics: metrics,
    defaultViewSection:
      obj.defaultViewSection === 'watchlist' ? 'watchlist' : 'all',
  };
}

function sanitizeGroups(raw: unknown): CustomCoinGroup[] {
  if (!Array.isArray(raw)) return [];
  const out: CustomCoinGroup[] = [];
  for (const item of raw.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<CustomCoinGroup>;
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 48) : '';
    if (!name) continue;
    const color =
      typeof obj.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(obj.color)
        ? obj.color
        : '#3fd2b6';
    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : `grp_${Date.now()}_${out.length}`,
      name,
      color,
      coinCodes: sanitizeStringArray(obj.coinCodes, 100),
      createdAt:
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
          ? obj.createdAt
          : Date.now(),
    });
  }
  return out;
}

function sanitizeLayoutSnapshot(raw: unknown): WorkspaceLayoutSnapshot {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Partial<WorkspaceLayoutSnapshot>;
  const viewLayout: ViewLayout =
    obj.viewLayout === 'cards' || obj.viewLayout === 'table'
      ? obj.viewLayout
      : 'auto';
  const quoteCurrency: QuoteCurrency =
    obj.quoteCurrency === 'BTC' ? 'BTC' : 'USD';
  const preferredCategory: AppCategory =
    typeof obj.preferredCategory === 'string' &&
    VALID_CATEGORIES.has(obj.preferredCategory)
      ? (obj.preferredCategory as AppCategory)
      : 'All';
  const sortKey: SortKey =
    typeof obj.sortKey === 'string' && VALID_SORT_KEYS.has(obj.sortKey)
      ? (obj.sortKey as SortKey)
      : 'rank';
  const sortOrder: SortOrder = obj.sortOrder === 'desc' ? 'desc' : 'asc';
  const chartTimeframe: ChartTimeframe =
    typeof obj.chartTimeframe === 'string' &&
    VALID_TIMEFRAMES.has(obj.chartTimeframe)
      ? (obj.chartTimeframe as ChartTimeframe)
      : '1h';
  const rawPage = Number(obj.pageSize);
  const pageSize = [25, 50, 100, 250].includes(rawPage) ? rawPage : 50;

  return {
    viewLayout,
    quoteCurrency,
    preferredCategory,
    selectedGroupId:
      typeof obj.selectedGroupId === 'string' && obj.selectedGroupId.trim()
        ? obj.selectedGroupId.trim()
        : null,
    sortKey,
    sortOrder,
    chartTimeframe,
    pageSize,
    compactRows: Boolean(obj.compactRows),
    excludeStablecoins: true,
    activeRules: sanitizeRules(obj.activeRules),
    btcVolumeFilter: sanitizeBtcVolumeFilter(obj.btcVolumeFilter),
    trendFilter: sanitizeTrendFilter(obj.trendFilter),
    listingAgeFilter: sanitizeListingAgeFilter(obj.listingAgeFilter),
    visibleColumns: sanitizeColumns(obj.visibleColumns),
    dashboardConfig: sanitizeDashboardConfig(obj.dashboardConfig),
  };
}

function sanitizeLayouts(raw: unknown): SavedWorkspaceLayout[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedWorkspaceLayout[] = [];
  for (const item of raw.slice(0, 25)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<SavedWorkspaceLayout>;
    const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 60) : '';
    if (!name) continue;
    out.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id.trim().slice(0, 64)
          : `layout_${Date.now()}_${out.length}`,
      name,
      config: sanitizeLayoutSnapshot(obj.config),
      createdAt:
        typeof obj.createdAt === 'number' && Number.isFinite(obj.createdAt)
          ? obj.createdAt
          : Date.now(),
    });
  }
  return out;
}

function mergeWorkspaceDefaults(
  raw?: Partial<UserPreferences>,
): UserPreferences {
  const base = cloneDefaultPreferences();
  if (!raw || typeof raw !== 'object') return base;

  const next: UserPreferences = {
    ...base,
    favorites:
      raw.favorites !== undefined
        ? sanitizeStringArray(raw.favorites, 250)
        : base.favorites,
    activeRules:
      raw.activeRules !== undefined
        ? sanitizeRules(raw.activeRules)
        : base.activeRules,
    excludeStablecoins: true,
    savedPresets:
      raw.savedPresets !== undefined
        ? sanitizePresets(raw.savedPresets)
        : base.savedPresets,
    btcVolumeFilter:
      raw.btcVolumeFilter !== undefined
        ? sanitizeBtcVolumeFilter(raw.btcVolumeFilter)
        : base.btcVolumeFilter,
    trendFilter:
      raw.trendFilter !== undefined
        ? sanitizeTrendFilter(raw.trendFilter)
        : base.trendFilter,
    listingAgeFilter:
      raw.listingAgeFilter !== undefined
        ? sanitizeListingAgeFilter(raw.listingAgeFilter)
        : base.listingAgeFilter,
    priceAlerts:
      raw.priceAlerts !== undefined
        ? sanitizeAlerts(raw.priceAlerts)
        : base.priceAlerts,
    customGroups:
      raw.customGroups !== undefined
        ? sanitizeGroups(raw.customGroups)
        : base.customGroups,
    selectedGroupId:
      raw.selectedGroupId === null
        ? null
        : typeof raw.selectedGroupId === 'string' && raw.selectedGroupId.trim()
          ? raw.selectedGroupId.trim()
          : base.selectedGroupId,
    savedLayouts:
      raw.savedLayouts !== undefined
        ? sanitizeLayouts(raw.savedLayouts)
        : base.savedLayouts,
    visibleColumns:
      raw.visibleColumns !== undefined
        ? sanitizeColumns(raw.visibleColumns)
        : base.visibleColumns,
    dashboardConfig:
      raw.dashboardConfig !== undefined
        ? sanitizeDashboardConfig(raw.dashboardConfig)
        : base.dashboardConfig,
    preferredCategory:
      typeof raw.preferredCategory === 'string' &&
      raw.preferredCategory !== 'Stablecoins' &&
      VALID_CATEGORIES.has(raw.preferredCategory)
        ? (raw.preferredCategory as AppCategory)
        : base.preferredCategory,
    sortKey:
      typeof raw.sortKey === 'string' && VALID_SORT_KEYS.has(raw.sortKey)
        ? (raw.sortKey as SortKey)
        : base.sortKey,
    sortOrder:
      raw.sortOrder === 'asc' || raw.sortOrder === 'desc'
        ? raw.sortOrder
        : base.sortOrder,
    chartTimeframe:
      typeof raw.chartTimeframe === 'string' &&
      VALID_TIMEFRAMES.has(raw.chartTimeframe)
        ? (raw.chartTimeframe as ChartTimeframe)
        : base.chartTimeframe,
    quoteCurrency:
      raw.quoteCurrency === 'BTC' || raw.quoteCurrency === 'USD'
        ? raw.quoteCurrency
        : base.quoteCurrency,
    viewLayout:
      raw.viewLayout === 'auto' ||
      raw.viewLayout === 'cards' ||
      raw.viewLayout === 'table'
        ? raw.viewLayout
        : base.viewLayout,
    autoRefreshSeconds:
      typeof raw.autoRefreshSeconds === 'number' &&
      [0, 30, 60, 120, 300].includes(raw.autoRefreshSeconds)
        ? raw.autoRefreshSeconds
        : base.autoRefreshSeconds,
    pageSize:
      typeof raw.pageSize === 'number' && [25, 50, 100, 250].includes(raw.pageSize)
        ? raw.pageSize
        : base.pageSize,
    compactRows:
      typeof raw.compactRows === 'boolean' ? raw.compactRows : base.compactRows,
    updatedAt:
      typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt)
        ? raw.updatedAt
        : Date.now(),
  };

  if (
    next.selectedGroupId &&
    !next.customGroups.some((g) => g.id === next.selectedGroupId)
  ) {
    next.selectedGroupId = null;
  }

  return next;
}

export function getLcwWorkspace(scopeKey: string): UserPreferences {
  const store = ensureStoreLoaded();
  if (!store[scopeKey]) {
    store[scopeKey] = cloneDefaultPreferences();
  }
  return store[scopeKey];
}

export function patchLcwWorkspace(
  scopeKey: string,
  patch: Partial<UserPreferences>,
): UserPreferences {
  const store = ensureStoreLoaded();
  const current = getLcwWorkspace(scopeKey);
  const merged = mergeWorkspaceDefaults({
    ...current,
    ...patch,
    updatedAt: Date.now(),
  });
  store[scopeKey] = merged;
  persistStore();
  return merged;
}

export function resetLcwWorkspace(
  scopeKey: string,
  mode: 'filters' | 'full',
): UserPreferences {
  const store = ensureStoreLoaded();
  if (mode === 'full') {
    const fresh = cloneDefaultPreferences();
    store[scopeKey] = fresh;
    persistStore();
    return fresh;
  }

  const current = getLcwWorkspace(scopeKey);
  const next: UserPreferences = {
    ...current,
    activeRules: [],
    excludeStablecoins: true,
    btcVolumeFilter: { ...DEFAULT_PREFERENCES.btcVolumeFilter },
    trendFilter: { ...DEFAULT_TREND_FILTER },
    listingAgeFilter: 'all',
    preferredCategory: 'All',
    selectedGroupId: null,
    updatedAt: Date.now(),
  };
  store[scopeKey] = next;
  persistStore();
  return next;
}

export function upsertLcwCustomGroup(
  scopeKey: string,
  input: Partial<CustomCoinGroup> & { name: string },
): UserPreferences {
  const current = getLcwWorkspace(scopeKey);
  const name = typeof input.name === 'string' ? input.name.trim().slice(0, 48) : '';
  if (!name) return current;
  const color =
    typeof input.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(input.color)
      ? input.color
      : '#3fd2b6';
  const coinCodes = sanitizeStringArray(input.coinCodes, 100);
  const id =
    typeof input.id === 'string' && input.id.trim()
      ? input.id.trim().slice(0, 64)
      : `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  const exists = current.customGroups.some((g) => g.id === id);
  const nextGroups = exists
    ? current.customGroups.map((g) =>
        g.id === id ? { ...g, name, color, coinCodes } : g,
      )
    : [...current.customGroups, { id, name, color, coinCodes, createdAt: Date.now() }];

  return patchLcwWorkspace(scopeKey, { customGroups: nextGroups });
}

export function deleteLcwCustomGroup(
  scopeKey: string,
  groupId: string,
): UserPreferences {
  const current = getLcwWorkspace(scopeKey);
  const nextGroups = current.customGroups.filter((g) => g.id !== groupId);
  const nextSelected =
    current.selectedGroupId === groupId ? null : current.selectedGroupId;
  return patchLcwWorkspace(scopeKey, {
    customGroups: nextGroups,
    selectedGroupId: nextSelected,
  });
}

export function saveLcwWorkspaceLayout(
  scopeKey: string,
  name: string,
  config: WorkspaceLayoutSnapshot,
): UserPreferences {
  const current = getLcwWorkspace(scopeKey);
  const cleanName = typeof name === 'string' ? name.trim().slice(0, 60) : '';
  if (!cleanName) return current;
  const layout: SavedWorkspaceLayout = {
    id: `layout_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    config: sanitizeLayoutSnapshot(config),
    createdAt: Date.now(),
  };
  return patchLcwWorkspace(scopeKey, {
    savedLayouts: [...current.savedLayouts, layout],
  });
}

export function restoreLcwWorkspaceLayout(
  scopeKey: string,
  layoutId: string,
): UserPreferences {
  const current = getLcwWorkspace(scopeKey);
  const target = current.savedLayouts.find((l) => l.id === layoutId);
  if (!target) return current;
  return patchLcwWorkspace(scopeKey, {
    ...target.config,
  });
}

export function deleteLcwWorkspaceLayout(
  scopeKey: string,
  layoutId: string,
): UserPreferences {
  const current = getLcwWorkspace(scopeKey);
  return patchLcwWorkspace(scopeKey, {
    savedLayouts: current.savedLayouts.filter((l) => l.id !== layoutId),
  });
}
