import {
  BookmarkPlus,
  Columns3,
  LayoutDashboard,
  LogIn,
  LogOut,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { useEffect, useState } from 'react';
import type { AppLanguage } from '../../../shared/types';
import { firebaseAuth, googleAuthProvider } from '../../lib/firebase.ts';
import {
  setLcwFirebaseIdToken,
  type TelegramUserSummary,
} from '../lib/api.ts';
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
import { ApiControlCenter } from './ApiControlCenter.tsx';

interface SettingsModalProps {
  lang?: AppLanguage;
  open: boolean;
  initialSection?: 'workspace' | 'api-control';
  onClose: () => void;
  preferences: UserPreferences;
  status: ApiStatusInfo | null;
  isTelegramMiniApp: boolean;
  telegramUser: TelegramUserSummary | null;
  isAdmin: boolean;
  adminActor: string | null;
  adminMethod: 'telegram' | 'firebase' | null;
  onAdminAuthChanged: () => Promise<void>;
  onMarketSynced: () => void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onSaveLayout: (name: string) => Promise<void>;
  onRestoreLayout: (layoutId: string) => Promise<void>;
  onDeleteLayout: (layoutId: string) => Promise<void>;
  onResetWorkspace: (mode: 'filters' | 'full') => Promise<void>;
}

export function SettingsModal({
  lang = 'en',
  open,
  initialSection = 'workspace',
  onClose,
  preferences,
  status,
  isTelegramMiniApp,
  telegramUser,
  isAdmin,
  adminActor,
  adminMethod,
  onAdminAuthChanged,
  onMarketSynced,
  onUpdatePreferences,
  onSaveLayout,
  onRestoreLayout,
  onDeleteLayout,
  onResetWorkspace,
}: SettingsModalProps) {
  const isFa = lang === 'fa';
  const [section, setSection] = useState<'workspace' | 'api-control'>('workspace');
  const [layoutName, setLayoutName] = useState('');
  const [savingLayout, setSavingLayout] = useState(false);
  const [confirmResetMode, setConfirmResetMode] = useState<'filters' | 'full' | null>(null);
  const [resetting, setResetting] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSection(isAdmin && initialSection === 'api-control' ? 'api-control' : 'workspace');
    }
  }, [open, initialSection, isAdmin]);

  useEffect(() => {
    if (!isAdmin && section === 'api-control') {
      setSection('workspace');
    }
  }, [isAdmin, section]);

  if (!open) return null;

  const toggleColumn = (key: TableColumnKey) => {
    const exists = preferences.visibleColumns.includes(key);
    if (exists && preferences.visibleColumns.length <= 2) {
      return;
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

  const handleAdminGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(firebaseAuth, googleAuthProvider);
      const token = await cred.user.getIdToken();
      setLcwFirebaseIdToken(token);
      await onAdminAuthChanged();
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : isFa ? 'ورود مدیر لغو شد.' : 'Administrator sign-in cancelled.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminSignOut = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(firebaseAuth);
      setLcwFirebaseIdToken(null);
      setSection('workspace');
      await onAdminAuthChanged();
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : isFa ? 'خروج ناموفق بود.' : 'Sign-out failed.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const traderFallback = isFa ? 'معامله‌گر' : 'Trader';
  const userDisplay = telegramUser
    ? telegramUser.username
      ? `${telegramUser.first_name ?? traderFallback} (@${telegramUser.username})`
      : `${telegramUser.first_name ?? traderFallback}`
    : isTelegramMiniApp
      ? isFa ? 'فضای کاری مینی‌اپ تلگرام' : 'Telegram Mini App Workspace'
      : isFa ? 'نشست خصوصی مرورگر' : 'Private Browser Session';

  return (
    <div
      dir={isFa ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={onClose}
    >
      <div
        className={`w-full ${
          section === 'api-control' && isAdmin ? 'max-w-5xl' : 'max-w-2xl'
        } rounded-3xl border border-slate-200/90 dark:border-white/[0.08] bg-white/98 dark:bg-[#0D0D10]/98 p-5 sm:p-6 text-slate-900 dark:text-[#F4F4F5] max-h-[90vh] overflow-y-auto space-y-5 shadow-2xl transition-[max-width] duration-200`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="settings-modal-title" className="text-lg sm:text-xl font-bold text-slate-950 dark:text-[#F4F4F5]">
              {section === 'api-control' && isAdmin
                ? isFa ? 'مرکز کنترل API' : 'API Control Center'
                : isFa ? 'تنظیمات فضا و ترمینال' : 'Workspace & Terminal Settings'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#8E8E93] mt-1">
              {section === 'api-control' && isAdmin
                ? isFa
                  ? 'مدیریت کلیدهای LiveCoinWatch، فیل‌اور خودکار، محدودیت نرخ و آمار مصرف (ویژه مدیر)'
                  : 'Administrator-only LiveCoinWatch API pool, failover, rate limits & analytics'
                : isFa
                  ? `${userDisplay} · تغییرات فقط در فضای کاری خصوصی شما اعمال می‌شود`
                  : `${userDisplay} · Changes apply strictly to your private workspace`}
            </p>
          </div>
          <button
            type="button"
            aria-label={isFa ? 'بستن تنظیمات' : 'Close settings'}
            onClick={onClose}
            className="w-8 h-8 -me-1 -mt-1 rounded-full flex items-center justify-center text-slate-400 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#1E1E24] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Admin-Only Section Switcher */}
        {isAdmin && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/[0.08] pb-3">
            <div className="inline-flex items-center p-1 rounded-full bg-slate-100/90 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setSection('workspace')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  section === 'workspace'
                    ? 'bg-white dark:bg-[#23232A] text-slate-950 dark:text-[#F4F4F5] shadow-sm'
                    : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{isFa ? 'تنظیمات فضا' : 'Workspace Settings'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSection('api-control')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  section === 'api-control'
                    ? 'bg-indigo-500 text-white shadow-[0_0_16px_rgba(99,102,241,0.3)]'
                    : 'text-slate-600 dark:text-zinc-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isFa ? 'مرکز کنترل API' : 'API Control Center'}</span>
              </button>
            </div>

            {adminMethod === 'firebase' && (
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void handleAdminSignOut()}
                className="px-3 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] hover:bg-slate-200/80 dark:hover:bg-[#222227] text-xs text-slate-700 dark:text-zinc-200 flex items-center gap-1.5 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{isFa ? 'خروج مدیر' : 'Sign Out Admin'}</span>
              </button>
            )}
          </div>
        )}

        {/* ADMIN API CONTROL CENTER SECTION */}
        {isAdmin && section === 'api-control' ? (
          <ApiControlCenter
            lang={lang}
            adminActor={adminActor}
            onMarketSynced={onMarketSynced}
          />
        ) : (
          <div className="space-y-5">
            {/* Display & Refresh Preferences */}
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">
                    {isFa ? 'به‌روزرسانی خودکار' : 'Auto-Refresh'}
                  </span>
                  <select
                    value={preferences.autoRefreshSeconds}
                    onChange={(e) => onUpdatePreferences({ autoRefreshSeconds: Number(e.target.value) })}
                    className="w-full rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-[#F4F4F5] focus:outline-none focus:border-indigo-500/80"
                  >
                    <option value={0} className="bg-white dark:bg-[#17171B]">{isFa ? 'فقط استریم زنده' : 'Live Stream Only'}</option>
                    <option value={30} className="bg-white dark:bg-[#17171B]">{isFa ? '۳۰ ثانیه' : '30 Seconds'}</option>
                    <option value={60} className="bg-white dark:bg-[#17171B]">{isFa ? '۶۰ ثانیه' : '60 Seconds'}</option>
                    <option value={120} className="bg-white dark:bg-[#17171B]">{isFa ? '۲ دقیقه' : '2 Minutes'}</option>
                    <option value={300} className="bg-white dark:bg-[#17171B]">{isFa ? '۵ دقیقه' : '5 Minutes'}</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">
                    {isFa ? 'تایم‌فریم پیش‌فرض نمودار' : 'Default Chart Timeframe'}
                  </span>
                  <select
                    value={
                      (['5m', '15m', '1h', '4h', '1d'] as ChartTimeframe[]).includes(
                        preferences.chartTimeframe
                      )
                        ? preferences.chartTimeframe
                        : '1h'
                    }
                    onChange={(e) => onUpdatePreferences({ chartTimeframe: e.target.value as ChartTimeframe })}
                    className="w-full rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] px-3.5 py-2 text-xs font-medium font-mono-tabular text-slate-900 dark:text-[#F4F4F5] focus:outline-none focus:border-indigo-500/80"
                  >
                    {(['5m', '15m', '1h', '4h', '1d'] as ChartTimeframe[]).map((tf) => (
                      <option key={tf} value={tf} className="bg-white dark:bg-[#17171B]">
                        {tf}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-zinc-300">
                    {isFa ? 'بخش پیش‌فرض شروع' : 'Startup Section'}
                  </span>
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
                    className="w-full rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#17171B] px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-[#F4F4F5] focus:outline-none focus:border-indigo-500/80"
                  >
                    <option value="all" className="bg-white dark:bg-[#17171B]">{isFa ? 'اسکرینر بازار' : 'Market Screener'}</option>
                    <option value="watchlist" className="bg-white dark:bg-[#17171B]">{isFa ? 'نشان‌شده‌های من' : 'My Watchlist'}</option>
                  </select>
                </label>
              </div>

              <label className="flex items-center justify-between rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418] px-4 py-3 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-slate-900 dark:text-[#F4F4F5]">
                    {isFa ? 'نمای فشرده جدول' : 'Compact Table Density'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-[#8E8E93]">
                    {isFa ? 'کاهش ارتفاع ردیف‌ها برای نمایش اطلاعات بیشتر در صفحه' : 'Reduces row height for higher screen density'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.compactRows}
                  onChange={(e) => onUpdatePreferences({ compactRows: e.target.checked })}
                  className="w-4 h-4 accent-indigo-500"
                />
              </label>
            </div>

            {/* Dashboard Overview Widgets */}
            <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#F4F4F5]">
                  <LayoutDashboard className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
                  <span>{isFa ? 'شاخص‌های نوار خلاصه بازار' : 'Dashboard Overview Strip'}</span>
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-zinc-300 cursor-pointer">
                  <span>{isFa ? 'نمایش نوار' : 'Show Strip'}</span>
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
                    className="w-4 h-4 accent-indigo-500"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {ALL_OVERVIEW_METRICS.map((metric) => {
                  const checked = preferences.dashboardConfig.overviewMetrics.includes(metric.key);
                  return (
                    <label
                      key={metric.key}
                      className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-indigo-500/60 bg-indigo-500/12 text-indigo-700 dark:text-indigo-200 font-medium'
                          : 'border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] text-slate-500 dark:text-[#8E8E93]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleOverviewMetric(metric.key)}
                        className="w-3.5 h-3.5 accent-indigo-500"
                      />
                      <span className="truncate">{isFa ? metric.labelFa : metric.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Table Column Configuration */}
            <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#F4F4F5]">
                  <Columns3 className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
                  <span>
                    {isFa
                      ? `ستون‌های جدول (${preferences.visibleColumns.length} از ${ALL_TABLE_COLUMNS.length})`
                      : `Table Columns (${preferences.visibleColumns.length} / ${ALL_TABLE_COLUMNS.length})`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePreferences({
                        visibleColumns: ALL_TABLE_COLUMNS.map((c) => c.key),
                      })
                    }
                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
                  >
                    {isFa ? 'نمایش همه' : 'Show All'}
                  </button>
                  <span className="text-slate-300 dark:text-white/20">·</span>
                  <button
                    type="button"
                    onClick={() => onUpdatePreferences({ visibleColumns: [...DEFAULT_VISIBLE_COLUMNS] })}
                    className="text-xs text-slate-500 dark:text-[#8E8E93] hover:text-slate-900 dark:hover:text-white"
                  >
                    {isFa ? 'پیش‌فرض‌ها' : 'Defaults'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {ALL_TABLE_COLUMNS.map((col) => {
                  const checked = preferences.visibleColumns.includes(col.key);
                  return (
                    <label
                      key={col.key}
                      className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-indigo-500/60 bg-indigo-500/12 text-indigo-700 dark:text-indigo-200 font-medium'
                          : 'border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] text-slate-500 dark:text-[#8E8E93]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleColumn(col.key)}
                        className="w-3.5 h-3.5 accent-indigo-500"
                      />
                      <span className="truncate">{isFa ? col.labelFa : col.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Saved Workspace Layouts */}
            <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418] p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#F4F4F5]">
                <BookmarkPlus className="w-4 h-4 text-indigo-500 dark:text-indigo-400" />
                <span>{isFa ? 'چیدمان‌های ذخیره‌شده فضا' : 'Saved Workspace Layouts'}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
                {isFa
                  ? 'ستون‌های جدول، مرتب‌سازی، فیلترها و نحوه نمایش فعلی را به‌عنوان یک قالب ذخیره کنید.'
                  : 'Save snapshots of your dashboard widgets, table columns, sorting, filters, and view mode.'}
              </p>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder={isFa ? 'نام چیدمان (مثلاً میز اسکلپ بیت‌کوین)...' : 'Layout name (e.g. BTC Scalping Desk)...'}
                  value={layoutName}
                  onChange={(e) => setLayoutName(e.target.value)}
                  maxLength={48}
                  className="flex-1 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F4F4F5] placeholder:text-slate-400 dark:placeholder:text-[#8E8E93] focus:outline-none focus:border-indigo-500/80"
                />
                <button
                  type="button"
                  disabled={!layoutName.trim() || savingLayout}
                  onClick={() => void handleCreateLayout()}
                  className="px-4 py-2 rounded-full bg-indigo-500 hover:bg-indigo-400 disabled:opacity-50 text-white font-semibold text-xs whitespace-nowrap shadow-[0_0_16px_rgba(99,102,241,0.3)] transition-colors"
                >
                  {savingLayout ? (isFa ? 'در حال ذخیره...' : 'Saving...') : (isFa ? 'ذخیره چیدمان' : 'Save Layout')}
                </button>
              </div>

              {preferences.savedLayouts.length > 0 && (
                <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] overflow-hidden">
                  {preferences.savedLayouts.map((layout) => (
                    <div key={layout.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-[#F4F4F5] truncate">{layout.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-[#8E8E93]">
                          {layout.config.quoteCurrency} · {layout.config.viewLayout} ·{' '}
                          {isFa
                            ? `${layout.config.visibleColumns.length} ستون`
                            : `${layout.config.visibleColumns.length} cols`}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void onRestoreLayout(layout.id)}
                          className="px-3 py-1 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-[#23232A] hover:bg-indigo-500 hover:text-white hover:border-indigo-500 text-slate-700 dark:text-zinc-200 font-medium transition-colors"
                        >
                          {isFa ? 'بازیابی' : 'Restore'}
                        </button>
                        <button
                          type="button"
                          aria-label={isFa ? `حذف چیدمان ${layout.name}` : `Delete layout ${layout.name}`}
                          onClick={() => void onDeleteLayout(layout.id)}
                          className="p-1.5 rounded-full text-slate-400 dark:text-[#8E8E93] hover:text-rose-500 dark:hover:text-rose-400 hover:bg-rose-500/10"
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
            <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418] p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#F4F4F5]">
                <RotateCcw className="w-4 h-4 text-amber-500 dark:text-[#E6C884]" />
                <span>{isFa ? 'بازنشانی فضای کاری شخصی' : 'Reset Personal Workspace'}</span>
              </div>

              {confirmResetMode ? (
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <span className="text-amber-800 dark:text-[#E6C884]">
                    {confirmResetMode === 'full'
                      ? isFa
                        ? 'کل فضای کاری شما (ستون‌ها، گروه‌ها، چیدمان‌ها، نشان‌ها، هشدارها و فیلترها) بازنشانی شود؟'
                        : 'Reset your entire workspace (columns, groups, layouts, favorites, alerts, and filters)?'
                      : isFa
                        ? 'فیلترهای فعال، جهت روند، دسته‌بندی و فیلتر حجم BTC بازنشانی شود؟'
                        : 'Reset active filter rules, trend direction, category, and BTC volume filter?'}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmResetMode(null)}
                      className="px-3 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] text-slate-700 dark:text-zinc-200"
                    >
                      {isFa ? 'انصراف' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      disabled={resetting}
                      onClick={() => void handleConfirmReset()}
                      className="px-3.5 py-1.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white font-semibold"
                    >
                      {resetting
                        ? isFa ? 'در حال بازنشانی...' : 'Resetting...'
                        : isFa ? 'تایید بازنشانی' : 'Confirm Reset'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmResetMode('filters')}
                    className="px-3.5 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] hover:bg-slate-100 dark:hover:bg-[#222227] text-xs font-medium text-slate-700 dark:text-zinc-200 transition-colors"
                  >
                    {isFa ? 'پاک‌کردن فیلترهای فعال' : 'Reset Active Filters'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetMode('full')}
                    className="px-3.5 py-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-600 dark:text-rose-300 transition-colors"
                  >
                    {isFa ? 'بازنشانی کامل فضای کاری به پیش‌فرض' : 'Reset Full Workspace to Defaults'}
                  </button>
                </div>
              )}
            </div>

            {/* LiveCoinWatch Feed Summary */}
            <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418] p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm font-semibold text-slate-900 dark:text-[#F4F4F5]">
                  {isFa ? 'وضعیت فید بازار و اتصال تلگرام' : 'Market Data & Telegram Integration'}
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setSection('api-control')}
                    className="px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/25 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                  >
                    <ShieldCheck className="w-3 h-3" />
                    <span>{isFa ? 'مرکز کنترل API' : 'API Control Center'}</span>
                  </button>
                )}
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-200/70 dark:border-white/[0.06]">
                <span className="text-slate-500 dark:text-[#8E8E93]">{isFa ? 'ارائه‌دهنده داده بازار' : 'Market Data Provider'}</span>
                <span className={status?.liveCoinWatchConfigured ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-[#E6C884] font-medium'}>
                  {status?.liveCoinWatchConfigured
                    ? isFa ? 'API رسمی LiveCoinWatch' : 'LiveCoinWatch Official API'
                    : isFa ? 'LiveCoinWatch (نیازمند کلید)' : 'LiveCoinWatch (Key Required)'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-200/70 dark:border-white/[0.06]">
                <span className="text-slate-500 dark:text-[#8E8E93]">{isFa ? 'بازه همگام‌سازی مرکزی' : 'Centralized Sync Cadence'}</span>
                <span className="font-mono-tabular text-slate-800 dark:text-zinc-200">
                  {status?.syncRunning === false
                    ? isFa ? 'متوقف شده توسط مدیر' : 'Paused by Admin'
                    : isFa
                      ? `استریم اشتراکی هر ${status?.refreshIntervalSeconds ?? 30} ثانیه`
                      : `${status?.refreshIntervalSeconds ?? 30}s shared stream`}
                </span>
              </div>
              <div className="flex items-center justify-between py-1 border-b border-slate-200/70 dark:border-white/[0.06]">
                <span className="text-slate-500 dark:text-[#8E8E93]">{isFa ? 'ربات تلگرام' : 'Telegram Bot'}</span>
                <span className={status?.telegramBotConfigured ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-[#E6C884] font-medium'}>
                  {status?.telegramBotConfigured
                    ? status.telegramBotUsername
                      ? isFa ? `فعال (@${status.telegramBotUsername.replace(/^@/, '')})` : `Active (@${status.telegramBotUsername.replace(/^@/, '')})`
                      : isFa ? 'تنظیم شده' : 'Configured'
                    : isFa ? 'تنظیم نشده' : 'Not Configured'}
                </span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span className="text-slate-500 dark:text-[#8E8E93]">{isFa ? 'احراز هویت فضای کاری' : 'Workspace Authentication'}</span>
                <span className="text-slate-800 dark:text-zinc-200 font-medium">
                  {telegramUser
                    ? isFa ? `تلگرام تاییدشده (#${telegramUser.id})` : `Verified Telegram (#${telegramUser.id})`
                    : isFa ? 'نشست مرورگر' : 'Browser Session'}
                </span>
              </div>
            </div>

            {/* Telegram Bot Command Reference */}
            <div className="space-y-2">
              <div className="text-sm font-semibold text-slate-900 dark:text-[#F4F4F5]">
                {isFa ? 'دستور ربات تلگرام' : 'Telegram Bot Command'}
              </div>
              <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418] divide-y divide-slate-200/70 dark:divide-white/[0.06] overflow-hidden">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-4 text-xs">
                  <span dir="ltr" className="font-mono-tabular font-semibold text-indigo-600 dark:text-indigo-400">/start</span>
                  <span className="text-slate-500 dark:text-[#8E8E93] text-end">
                    {isFa
                      ? 'پیام خوش‌آمدگویی و دکمه ورود مستقیم به مینی‌اپ'
                      : 'Welcome message and Mini App launch button'}
                  </span>
                </div>
              </div>
            </div>

            {/* Discreet Administrator Verification Entry (only shown when not yet admin) */}
            {!isAdmin && (
              <div className="rounded-2xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#141418] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-500 dark:text-[#8E8E93]">
                  <span className="text-slate-800 dark:text-zinc-200 font-medium">
                    {isFa ? 'مدیر سایت هستید؟' : 'Site Administrator?'}
                  </span>{' '}
                  {isFa
                    ? 'برای دسترسی به مرکز کنترل API حساب مدیر خود را تایید کنید.'
                    : 'Verify your administrator account to unlock API Control Center.'}
                  {authError && (
                    <div className="text-rose-500 dark:text-rose-300 mt-1">{authError}</div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleAdminGoogleSignIn()}
                  className="px-3.5 py-1.5 rounded-full border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#17171B] hover:bg-slate-100 dark:hover:bg-[#222227] text-xs font-medium text-slate-800 dark:text-[#F4F4F5] flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 text-indigo-500 dark:text-indigo-400" />
                  <span>
                    {authBusy
                      ? isFa ? 'در حال تایید...' : 'Verifying...'
                      : isFa ? 'ورود مدیر' : 'Admin Sign-In'}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
