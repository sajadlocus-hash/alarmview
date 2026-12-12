import { BookmarkPlus, Columns3, LayoutDashboard, RotateCcw, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { TelegramUserSummary } from '../lib/api.ts';
import {
  ALL_OVERVIEW_METRICS,
  ALL_TABLE_COLUMNS,
  DEFAULT_VISIBLE_COLUMNS,
  type ApiStatusInfo,
  type ChartTimeframe,
  type OverviewMetricKey,
  type TableColumnKey,
  type UserPreferences,
} from '../shared/types.ts';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  preferences: UserPreferences;
  status: ApiStatusInfo | null;
  isTelegramMiniApp: boolean;
  telegramUser: TelegramUserSummary | null;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onSaveLayout: (name: string) => Promise<void>;
  onRestoreLayout: (layoutId: string) => Promise<void>;
  onDeleteLayout: (layoutId: string) => Promise<void>;
  onResetWorkspace: (mode: 'filters' | 'full') => Promise<void>;
}

const BOT_COMMANDS = [
  { cmd: '/start', desc: 'Welcome message and Mini App launch button' },
  { cmd: '/app', desc: 'Open the cryptocurrency market screener' },
  { cmd: '/watchlist', desc: 'Live LiveCoinWatch quotes for saved favorites' },
  { cmd: '/filters', desc: 'Guide to multi-condition and BTC volume filters' },
  { cmd: '/reset', desc: 'Reset saved filter rules after confirmation' },
  { cmd: '/about', desc: 'Data source and platform details' },
  { cmd: '/help', desc: 'List available Telegram bot commands' },
];

export function SettingsModal({
  open,
  onClose,
  preferences,
  status,
  isTelegramMiniApp,
  telegramUser,
  onUpdatePreferences,
  onSaveLayout,
  onRestoreLayout,
  onDeleteLayout,
  onResetWorkspace,
}: SettingsModalProps) {
  const [layoutName, setLayoutName] = useState('');
  const [savingLayout, setSavingLayout] = useState(false);
  const [confirmResetMode, setConfirmResetMode] = useState<'filters' | 'full' | null>(null);
  const [resetting, setResetting] = useState(false);

  if (!open) return null;

  const toggleColumn = (key: TableColumnKey) => {
    const exists = preferences.visibleColumns.includes(key);
    if (exists && preferences.visibleColumns.length <= 2) {
      return; // always preserve at least 2 readable columns
    }
    const next = exists
      ? preferences.visibleColumns.filter((c) => c !== key)
      : [...preferences.visibleColumns, key];
    onUpdatePreferences({ visibleColumns: next });
  };

  const toggleOverviewMetric = (key: OverviewMetricKey) => {
    const exists = preferences.dashboardConfig.overviewMetrics.includes(key);
    const nextMetrics = exists
      ? preferences.dashboardConfig.overviewMetrics.filter((m) => m !== key)
      : [...preferences.dashboardConfig.overviewMetrics, key];
    onUpdatePreferences({
      dashboardConfig: {
        ...preferences.dashboardConfig,
        overviewMetrics: nextMetrics,
      },
    });
  };

  const handleCreateLayout = async () => {
    if (!layoutName.trim() || savingLayout) return;
    setSavingLayout(true);
    try {
      await onSaveLayout(layoutName.trim());
      setLayoutName('');
    } finally {
      setSavingLayout(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!confirmResetMode || resetting) return;
    setResetting(true);
    try {
      await onResetWorkspace(confirmResetMode);
      setConfirmResetMode(null);
    } finally {
      setResetting(false);
    }
  };

  const userDisplay = telegramUser
    ? telegramUser.username
      ? `${telegramUser.first_name ?? 'Trader'} (@${telegramUser.username})`
      : `${telegramUser.first_name ?? 'Trader'}`
    : isTelegramMiniApp
      ? 'Telegram Mini App Workspace'
      : 'Private Browser Session';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className="glass-panel w-full max-w-2xl rounded-2xl p-6 text-slate-100 max-h-[90vh] overflow-y-auto space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="settings-modal-title" className="text-xl font-semibold text-white">
              Workspace &amp; Terminal Settings
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {userDisplay} · Changes apply strictly to your private workspace
            </p>
          </div>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="p-2 -mr-2 -mt-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Display & Refresh Preferences */}
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Auto-Refresh</span>
              <select
                value={preferences.autoRefreshSeconds}
                onChange={(e) => onUpdatePreferences({ autoRefreshSeconds: Number(e.target.value) })}
                className="w-full glass-control rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
              >
                <option value={0} className="bg-[#16161b]">Manual Only</option>
                <option value={30} className="bg-[#16161b]">30 Seconds</option>
                <option value={60} className="bg-[#16161b]">60 Seconds</option>
                <option value={120} className="bg-[#16161b]">2 Minutes</option>
                <option value={300} className="bg-[#16161b]">5 Minutes</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Default Chart Timeframe</span>
              <select
                value={preferences.chartTimeframe}
                onChange={(e) => onUpdatePreferences({ chartTimeframe: e.target.value as ChartTimeframe })}
                className="w-full glass-control rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
              >
                {(['5m', '15m', '1h', '4h', '1d'] as ChartTimeframe[]).map((tf) => (
                  <option key={tf} value={tf} className="bg-[#16161b]">
                    {tf}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-300">Startup Section</span>
              <select
                value={preferences.dashboardConfig.defaultViewSection}
                onChange={(e) =>
                  onUpdatePreferences({
                    dashboardConfig: {
                      ...preferences.dashboardConfig,
                      defaultViewSection: e.target.value === 'watchlist' ? 'watchlist' : 'all',
                    },
                  })
                }
                className="w-full glass-control rounded-lg px-3 py-2 text-sm text-slate-100 focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
              >
                <option value="all" className="bg-[#16161b]">Market Screener</option>
                <option value="watchlist" className="bg-[#16161b]">My Watchlist</option>
              </select>
            </label>
          </div>

          <label className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3 cursor-pointer">
            <div>
              <div className="text-sm font-medium text-slate-200">Compact Table Density</div>
              <div className="text-xs text-slate-400">Reduces row height for higher screen density</div>
            </div>
            <input
              type="checkbox"
              checked={preferences.compactRows}
              onChange={(e) => onUpdatePreferences({ compactRows: e.target.checked })}
              className="w-4 h-4 accent-[#3fd2b6]"
            />
          </label>
        </div>

        {/* Dashboard Overview Widgets */}
        <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <LayoutDashboard className="w-4 h-4 text-[#3fd2b6]" />
              <span>Dashboard Overview Strip</span>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <span>Show Strip</span>
              <input
                type="checkbox"
                checked={preferences.dashboardConfig.showOverviewStrip}
                onChange={(e) =>
                  onUpdatePreferences({
                    dashboardConfig: {
                      ...preferences.dashboardConfig,
                      showOverviewStrip: e.target.checked,
                    },
                  })
                }
                className="w-4 h-4 accent-[#3fd2b6]"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ALL_OVERVIEW_METRICS.map((metric) => {
              const checked = preferences.dashboardConfig.overviewMetrics.includes(metric.key);
              return (
                <label
                  key={metric.key}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors ${
                    checked
                      ? 'border-[#3fd2b6]/45 bg-[#3fd2b6]/10 text-white'
                      : 'border-white/[0.07] bg-white/[0.02] text-slate-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleOverviewMetric(metric.key)}
                    className="w-3.5 h-3.5 accent-[#3fd2b6]"
                  />
                  <span className="truncate">{metric.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Table Column Configuration */}
        <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
              <Columns3 className="w-4 h-4 text-[#3fd2b6]" />
              <span>Table Columns ({preferences.visibleColumns.length} / {ALL_TABLE_COLUMNS.length})</span>
            </div>
            <button
              type="button"
              onClick={() => onUpdatePreferences({ visibleColumns: [...DEFAULT_VISIBLE_COLUMNS] })}
              className="text-xs text-[#3fd2b6] hover:underline"
            >
              Show All Columns
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ALL_TABLE_COLUMNS.map((col) => {
              const checked = preferences.visibleColumns.includes(col.key);
              return (
                <label
                  key={col.key}
                  className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors ${
                    checked
                      ? 'border-[#3fd2b6]/45 bg-[#3fd2b6]/10 text-white'
                      : 'border-white/[0.07] bg-white/[0.02] text-slate-400'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleColumn(col.key)}
                    className="w-3.5 h-3.5 accent-[#3fd2b6]"
                  />
                  <span className="truncate">{col.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Saved Workspace Layouts */}
        <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <BookmarkPlus className="w-4 h-4 text-[#3fd2b6]" />
            <span>Saved Workspace Layouts</span>
          </div>
          <p className="text-xs text-slate-400">
            Save snapshots of your dashboard widgets, table columns, sorting, filters, and view mode.
          </p>

          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Layout name (e.g. BTC Scalping Desk)..."
              value={layoutName}
              onChange={(e) => setLayoutName(e.target.value)}
              maxLength={48}
              className="flex-1 glass-control rounded-lg px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-[#3fd2b6]"
            />
            <button
              type="button"
              disabled={!layoutName.trim() || savingLayout}
              onClick={() => void handleCreateLayout()}
              className="px-3.5 py-2 rounded-lg bg-[#3fd2b6] hover:bg-[#35bda3] disabled:opacity-50 text-slate-950 font-semibold text-xs whitespace-nowrap"
            >
              {savingLayout ? 'Saving...' : 'Save Layout'}
            </button>
          </div>

          {preferences.savedLayouts.length > 0 && (
            <div className="divide-y divide-white/[0.06] rounded-lg border border-white/[0.07] bg-white/[0.02]">
              {preferences.savedLayouts.map((layout) => (
                <div key={layout.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-200 truncate">{layout.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {layout.config.quoteCurrency} · {layout.config.viewLayout} · {layout.config.visibleColumns.length} cols
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onRestoreLayout(layout.id)}
                      className="px-2.5 py-1 rounded-md bg-white/[0.08] hover:bg-[#3fd2b6] hover:text-slate-950 text-slate-200 font-medium transition-colors"
                    >
                      Restore
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete layout ${layout.name}`}
                      onClick={() => void onDeleteLayout(layout.id)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Workspace Reset Controls */}
        <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
            <RotateCcw className="w-4 h-4 text-amber-400" />
            <span>Reset Personal Workspace</span>
          </div>

          {confirmResetMode ? (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-amber-200">
                {confirmResetMode === 'full'
                  ? 'Reset your entire workspace (columns, groups, layouts, favorites, alerts, and filters)?'
                  : 'Reset active filter rules, category, and BTC volume filter?'}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmResetMode(null)}
                  className="px-3 py-1.5 rounded-md glass-control text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => void handleConfirmReset()}
                  className="px-3 py-1.5 rounded-md bg-rose-500 hover:bg-rose-600 text-white font-semibold"
                >
                  {resetting ? 'Resetting...' : 'Confirm Reset'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetMode('filters')}
                className="px-3.5 py-2 rounded-lg glass-control text-xs font-medium text-slate-200 hover:text-white"
              >
                Reset Active Filters
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetMode('full')}
                className="px-3.5 py-2 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-300"
              >
                Reset Full Workspace to Defaults
              </button>
            </div>
          )}
        </div>

        {/* LiveCoinWatch Feed Configuration */}
        <div className="rounded-xl border border-white/[0.08] bg-[#16161b]/90 p-4 space-y-2.5 text-xs">
          <div className="text-sm font-semibold text-slate-200">Market Data &amp; Telegram Integration</div>
          <div className="flex items-center justify-between py-1 border-b border-white/[0.05]">
            <span className="text-slate-400">LiveCoinWatch API</span>
            <span className={status?.liveCoinWatchConfigured ? 'text-emerald-400 font-medium' : 'text-amber-300 font-medium'}>
              {status?.liveCoinWatchConfigured ? 'Connected' : 'API Key Missing'}
            </span>
          </div>
          <div className="flex items-center justify-between py-1 border-b border-white/[0.05]">
            <span className="text-slate-400">Daily Credits Remaining</span>
            <span className="font-mono-tabular text-slate-200">
              {status?.creditsRemaining !== null && status?.creditsRemaining !== undefined
                ? `${status.creditsRemaining.toLocaleString()} / ${status.dailyCreditsLimit?.toLocaleString() ?? 'N/A'}`
                : 'N/A'}
            </span>
          </div>
          <div className="flex items-center justify-between py-1 border-b border-white/[0.05]">
            <span className="text-slate-400">Telegram Bot</span>
            <span className={status?.telegramBotConfigured ? 'text-emerald-400 font-medium' : 'text-amber-300 font-medium'}>
              {status?.telegramBotConfigured
                ? status.telegramBotUsername
                  ? `Active (@${status.telegramBotUsername})`
                  : 'Configured'
                : 'Not Configured'}
            </span>
          </div>
          <div className="flex items-center justify-between py-1">
            <span className="text-slate-400">Workspace Authentication</span>
            <span className="text-slate-200 font-medium">
              {telegramUser ? `Verified Telegram (#${telegramUser.id})` : 'Browser Session'}
            </span>
          </div>
        </div>

        {/* Telegram Bot Command Reference */}
        <div className="space-y-2">
          <div className="text-sm font-semibold text-slate-200">Telegram Bot Commands</div>
          <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] divide-y divide-white/[0.05]">
            {BOT_COMMANDS.map((item) => (
              <div key={item.cmd} className="px-3.5 py-2 flex items-center justify-between gap-4 text-xs">
                <span className="font-mono-tabular font-semibold text-[#3fd2b6]">{item.cmd}</span>
                <span className="text-slate-400 text-right">{item.desc}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
