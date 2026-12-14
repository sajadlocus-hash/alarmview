import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Bookmark,
  CalendarClock,
  CandlestickChart,
  ChevronRight,
  ClipboardCheck,
  Clock,
  FileSpreadsheet,
  Flame,
  GitBranch,
  Home,
  Landmark,
  Newspaper,
  Send,
  Wallet,
} from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeUserScopeKey } from '../lib/scopedStorage';
import type {
  AppLanguage,
  ChartInterval,
  CryptoPortfolio,
  MacroDashboardResponse,
  MarketTicker,
  NotificationLog,
  PriceAlarm,
  TelegramStatus,
  TelegramUser,
  TradeScenario,
  WatchlistAsset,
} from '../../shared/types';
import {
  formatCountdownMs,
  isSessionOpenNow,
  SESSION_DEFINITIONS,
} from '../../shared/sessions';
import { formatPrice } from '../lib/format';
import type { BottomNavTabId } from './BottomNavBar';
import CoinBadge from './CoinBadge';

interface HomeViewProps {
  lang: AppLanguage;
  userScopeKey?: string;
  authHeaders: (extra?: Record<string, string>) => Record<string, string>;
  authUser: TelegramUser | null;
  watchlist: WatchlistAsset[];
  tickers: MarketTicker[];
  alarms: PriceAlarm[];
  logs: NotificationLog[];
  telegramStatus: TelegramStatus | null;
  onNavigateTab: (tab: BottomNavTabId) => void;
  onSelectSymbolAndChart: (symbol: string, tf?: ChartInterval) => void;
}

const TEHRAN_CLOCK_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Tehran',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function formatTehranClock(now: Date): string {
  return TEHRAN_CLOCK_FORMATTER.format(now);
}

interface HomeWidgetsCache {
  portfolios: CryptoPortfolio[];
  activePortfolioId: string;
  portfolioTickers: MarketTicker[];
  scenarios: TradeScenario[];
  macro: MacroDashboardResponse | null;
}

const homeWidgetsCache = new Map<string, HomeWidgetsCache>();

function HomeView({
  lang,
  userScopeKey,
  authHeaders,
  authUser,
  watchlist,
  tickers,
  alarms,
  logs,
  telegramStatus,
  onNavigateTab,
  onSelectSymbolAndChart,
}: HomeViewProps) {
  const scopeKey = normalizeUserScopeKey(userScopeKey);
  const authHeadersRef = useRef(authHeaders);
  authHeadersRef.current = authHeaders;
  const cached = homeWidgetsCache.get(scopeKey);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [portfolios, setPortfolios] = useState<CryptoPortfolio[]>(
    () => cached?.portfolios ?? [],
  );
  const [activePortfolioId, setActivePortfolioId] = useState<string>(
    () => cached?.activePortfolioId ?? '',
  );
  const [portfolioTickers, setPortfolioTickers] = useState<MarketTicker[]>(
    () => cached?.portfolioTickers ?? [],
  );
  const [scenarios, setScenarios] = useState<TradeScenario[]>(
    () => cached?.scenarios ?? [],
  );
  const [macro, setMacro] = useState<MacroDashboardResponse | null>(
    () => cached?.macro ?? null,
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!document.hidden) setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadWidgets = useCallback(
    async (signal?: AbortSignal) => {
      const headers = authHeadersRef.current();
      const [pfRes, scRes, nwRes] = await Promise.allSettled([
        fetch('/api/portfolios', { headers, signal }),
        fetch('/api/scenarios', { headers, signal }),
        fetch('/api/news', { headers, signal }),
      ]);

      if (signal?.aborted) return;

      const prevCache = homeWidgetsCache.get(scopeKey);
      let nextPortfolios = prevCache?.portfolios ?? [];
      let nextActiveId = prevCache?.activePortfolioId ?? '';
      let nextTickers = prevCache?.portfolioTickers ?? [];
      let nextScenarios = prevCache?.scenarios ?? [];
      let nextMacro = prevCache?.macro ?? null;

      if (pfRes.status === 'fulfilled' && pfRes.value.ok) {
        try {
          const pfData = (await pfRes.value.json()) as {
            portfolios?: CryptoPortfolio[];
            activePortfolioId?: string;
            tickers?: MarketTicker[];
          };
          nextPortfolios = pfData.portfolios ?? [];
          nextActiveId = pfData.activePortfolioId ?? '';
          nextTickers = pfData.tickers ?? [];
          setPortfolios(nextPortfolios);
          setActivePortfolioId(nextActiveId);
          setPortfolioTickers(nextTickers);
        } catch {
          // Ignore parse error
        }
      }

      if (scRes.status === 'fulfilled' && scRes.value.ok) {
        try {
          const scData = (await scRes.value.json()) as { scenarios?: TradeScenario[] };
          nextScenarios = scData.scenarios ?? [];
          setScenarios(nextScenarios);
        } catch {
          // Ignore parse error
        }
      }

      if (nwRes.status === 'fulfilled' && nwRes.value.ok) {
        try {
          const nwData = (await nwRes.value.json()) as MacroDashboardResponse;
          nextMacro = nwData;
          setMacro(nwData);
        } catch {
          // Ignore parse error
        }
      }

      homeWidgetsCache.set(scopeKey, {
        portfolios: nextPortfolios,
        activePortfolioId: nextActiveId,
        portfolioTickers: nextTickers,
        scenarios: nextScenarios,
        macro: nextMacro,
      });
    },
    [scopeKey],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadWidgets(controller.signal);
    return () => controller.abort();
  }, [loadWidgets]);

  const tickerMap = useMemo(() => {
    const map = new Map<string, MarketTicker>();
    for (const tk of portfolioTickers) map.set(tk.symbol, tk);
    for (const tk of tickers) map.set(tk.symbol, tk);
    return map;
  }, [portfolioTickers, tickers]);

  const nowDate = useMemo(() => new Date(nowMs), [nowMs]);
  const nowMinute = Math.floor(nowMs / 60_000);

  const sessionStatuses = useMemo(() => {
    const refDate = new Date(nowMinute * 60_000);
    return SESSION_DEFINITIONS.map((s) => ({
      id: s.id,
      fa: s.shortFa,
      en: s.shortEn,
      dot: s.accentBar,
      open: isSessionOpenNow(refDate, s),
    }));
  }, [nowMinute]);

  // Portfolio live valuation summary
  const portfolioSummary = useMemo(() => {
    const targetList =
      portfolios.find((p) => p.id === activePortfolioId) ?? portfolios[0] ?? null;
    const allHoldings = targetList?.holdings ?? [];
    let totalCost = 0;
    let totalValue = 0;
    for (const h of allHoldings) {
      const effectivePrice =
        h.status === 'stopped_out'
          ? (h.stoppedOutPrice ?? h.stopLossPrice ?? h.avgBuyPrice)
          : (tickerMap.get(h.symbol)?.price ?? h.avgBuyPrice);
      totalCost += h.quantity * h.avgBuyPrice;
      totalValue += h.quantity * effectivePrice;
    }
    const pnlUsd = totalValue - totalCost;
    const pnlPct = totalCost > 0 ? (pnlUsd / totalCost) * 100 : 0;
    return {
      count: portfolios.length,
      activeName: targetList?.name ?? '',
      holdingsCount: allHoldings.length,
      totalValue,
      pnlUsd,
      pnlPct,
    };
  }, [activePortfolioId, portfolios, tickerMap]);

  const activeAlarms = useMemo(
    () => alarms.filter((a) => a.status === 'active'),
    [alarms],
  );
  const triggeredAlarms = useMemo(
    () => alarms.filter((a) => a.status === 'triggered'),
    [alarms],
  );

  const watchingScenarios = useMemo(
    () =>
      scenarios.filter(
        (s) => s.status === 'planned' || s.status === 'watching' || s.status === 'active',
      ),
    [scenarios],
  );

  const nextHighEvent = useMemo(() => {
    if (!macro?.calendarEvents.length) return null;
    return (
      macro.calendarEvents.find(
        (ev) => ev.timestampMs > nowMs && ev.country === 'USD' && ev.impact === 'High',
      ) ??
      macro.calendarEvents.find((ev) => ev.timestampMs > nowMs && ev.impact === 'High') ??
      null
    );
  }, [macro, nowMs]);

  const fedIndicator = useMemo(
    () => macro?.indicators.find((i) => i.id === 'fed_rate') ?? null,
    [macro],
  );

  const quickNavCards: Array<{
    id: BottomNavTabId;
    fa: string;
    en: string;
    descFa: string;
    descEn: string;
    icon: typeof CandlestickChart;
    accent: string;
  }> = [
    {
      id: 'workspace',
      fa: 'نمودار و آلارم',
      en: 'Chart & Alarms',
      descFa: 'رسم و آلارم لحظه‌ای روی چارت',
      descEn: 'Live chart & instant price alerts',
      icon: CandlestickChart,
      accent: 'text-indigo-600 dark:text-indigo-300 bg-indigo-500/12 border-indigo-500/25',
    },
    {
      id: 'portfolio',
      fa: 'سبد ارز دیجیتال',
      en: 'Portfolio',
      descFa: 'سود/ضرر، سهم کوین‌ها و حد ضرر',
      descEn: 'Live PnL, allocation & stop-loss',
      icon: Wallet,
      accent: 'text-emerald-600 dark:text-emerald-300 bg-emerald-500/12 border-emerald-500/25',
    },
    {
      id: 'sessions',
      fa: 'سشن‌های معاملاتی',
      en: 'Sessions',
      descFa: 'ساعت سشن‌ها و آلارم باز شدن',
      descEn: 'Global desks & open alarms',
      icon: Clock,
      accent: 'text-amber-600 dark:text-amber-300 bg-amber-500/12 border-amber-500/25',
    },
    {
      id: 'scenarios',
      fa: 'سناریونویسی ترید',
      en: 'Scenarios',
      descFa: 'پلن A/B و شروط قبل ورود',
      descEn: 'If-Then playbooks & invalidation',
      icon: GitBranch,
      accent: 'text-violet-600 dark:text-violet-300 bg-violet-500/12 border-violet-500/25',
    },
    {
      id: 'news',
      fa: 'اخبار و نرخ بهره',
      en: 'Macro & News',
      descFa: 'نرخ بهره، CPI، PPI و بیکاری',
      descEn: 'Fed Rate, CPI, PPI & Calendar',
      icon: Newspaper,
      accent: 'text-rose-600 dark:text-rose-300 bg-rose-500/12 border-rose-500/25',
    },
    {
      id: 'watchlist',
      fa: 'واچ‌لیست و تحلیل',
      en: 'Watchlist',
      descFa: 'یادداشت تحلیلی و سطوح کلیدی',
      descEn: 'Multi-list coin thesis & levels',
      icon: Bookmark,
      accent: 'text-sky-600 dark:text-sky-300 bg-sky-500/12 border-sky-500/25',
    },
    {
      id: 'flow',
      fa: 'Flow نقدینگی',
      en: 'Flow Map',
      descFa: 'ورود و خروج پول کوین‌ها و دسته‌ها',
      descEn: 'Capital inflow/outflow & sectors',
      icon: Activity,
      accent: 'text-indigo-600 dark:text-indigo-300 bg-indigo-500/12 border-indigo-500/25',
    },
    {
      id: 'liveCoinWatch',
      fa: 'بازار زنده (LCW)',
      en: 'Live Market',
      descFa: 'دامیننس و کل بازار رمزارز',
      descEn: 'Market cap, dominance & ranks',
      icon: BarChart3,
      accent: 'text-cyan-600 dark:text-cyan-300 bg-cyan-500/12 border-cyan-500/25',
    },
    {
      id: 'tradeExcel',
      fa: 'اکسل و ژورنال',
      en: 'Trade Excel',
      descFa: 'محاسبه سود و دفترچه معاملات',
      descEn: 'Trade ledger & analytics sheet',
      icon: FileSpreadsheet,
      accent: 'text-teal-600 dark:text-teal-300 bg-teal-500/12 border-teal-500/25',
    },
    {
      id: 'checklist',
      fa: 'چک‌لیست ترید',
      en: 'Checklist',
      descFa: 'تایید شرایط ورود پیش از ترید',
      descEn: 'Pre-trade confirmation score',
      icon: ClipboardCheck,
      accent: 'text-orange-600 dark:text-orange-300 bg-orange-500/12 border-orange-500/25',
    },
  ];

  const watchlistDisplay = useMemo(() => watchlist.slice(0, 8), [watchlist]);

  return (
    <div className="animate-view-enter max-w-[1280px] mx-auto w-full px-3 sm:px-6 py-4 space-y-4">
      {/* Hero Command Center Header */}
      <section className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/12 border border-indigo-500/25 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
              <Home className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-base sm:text-lg font-bold text-slate-950 dark:text-[#F4F4F5]">
                {lang === 'en'
                  ? `Welcome${authUser?.firstName ? `, ${authUser.firstName}` : ''} — Trading Command Center`
                  : `خوش آمدید${authUser?.firstName ? `، ${authUser.firstName}` : ''} — مرکز فرماندهی ترید`}
              </h1>
              <p className="text-xs text-slate-500 dark:text-[#8E8E93] mt-0.5">
                {lang === 'en'
                  ? 'Live portfolio valuation, active price alerts, trading sessions, scenarios, and US macro calendar in one view.'
                  : 'نمای یکپارچه سبد ارز، آلارم‌های فعال، وضعیت سشن‌های جهانی، سناریوهای معاملاتی و شاخص‌های اقتصاد کلان.'}
              </p>
            </div>
          </div>

          {/* Live Tehran Time + Session Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateTab('sessions')}
              className="flex items-center gap-2 rounded-xl bg-slate-50 dark:bg-[#0D0E12] border border-slate-200/80 dark:border-white/[0.08] px-3 py-2 cursor-pointer hover:border-indigo-500/40 transition-colors"
            >
              <Clock className="w-4 h-4 text-indigo-500" />
              <span className="font-mono-num text-xs font-bold text-slate-900 dark:text-zinc-100 tabular-nums" dir="ltr">
                {formatTehranClock(nowDate)}
              </span>
              <div className="hidden sm:flex items-center gap-1 border-s border-slate-200 dark:border-white/[0.08] ps-2">
                {sessionStatuses.map((s) => (
                  <span
                    key={s.id}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium ${
                      s.open
                        ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                        : 'text-slate-400 dark:text-zinc-500'
                    }`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${s.open ? s.dot : 'bg-slate-400/40'}`} />
                    {lang === 'en' ? s.en : s.fa}
                  </span>
                ))}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('workspace')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer shadow-sm"
            >
              <CandlestickChart className="w-4 h-4" />
              {lang === 'en' ? 'Open Chart' : 'باز کردن چارت'}
            </button>
          </div>
        </div>

        {/* 4 Unified KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {/* 1. Portfolio KPI */}
          <button
            type="button"
            onClick={() => onNavigateTab('portfolio')}
            className="text-start rounded-xl bg-slate-50/90 dark:bg-[#0D0E12] border border-slate-200/80 dark:border-white/[0.06] hover:border-indigo-500/40 p-3.5 transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-500 dark:text-[#8E8E93]">
                {lang === 'en' ? 'Active Portfolio' : 'ارزش سبد ارز فعال'}
              </span>
              <Wallet className="w-4 h-4 text-emerald-500" />
            </div>
            <div className="font-mono-num text-lg font-extrabold text-slate-950 dark:text-[#F4F4F5] tabular-nums" dir="ltr">
              {portfolioSummary.holdingsCount > 0
                ? `$${portfolioSummary.totalValue.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
                : lang === 'en'
                  ? 'Empty Basket'
                  : 'بدون دارایی'}
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400 truncate max-w-[140px]">
                {portfolioSummary.activeName || (lang === 'en' ? 'Tap to build portfolio' : 'کلیک برای ساخت سبد')}
              </span>
              {portfolioSummary.holdingsCount > 0 && (
                <span
                  dir="ltr"
                  className={`font-mono-num font-bold ${
                    portfolioSummary.pnlUsd >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {portfolioSummary.pnlUsd >= 0 ? '+' : ''}
                  {portfolioSummary.pnlPct.toFixed(2)}%
                </span>
              )}
            </div>
          </button>

          {/* 2. Alarms KPI */}
          <button
            type="button"
            onClick={() => onNavigateTab('alarms')}
            className="text-start rounded-xl bg-slate-50/90 dark:bg-[#0D0E12] border border-slate-200/80 dark:border-white/[0.06] hover:border-indigo-500/40 p-3.5 transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-500 dark:text-[#8E8E93]">
                {lang === 'en' ? 'Active Price Alerts' : 'آلارم‌های فعال'}
              </span>
              <Bell className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="font-mono-num text-lg font-extrabold text-slate-950 dark:text-[#F4F4F5] tabular-nums">
              {activeAlarms.length}{' '}
              <span className="text-xs font-normal text-slate-400">
                {lang === 'en' ? 'active' : 'فعال'}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#8E8E93]">
              <span>
                {lang === 'en'
                  ? `${triggeredAlarms.length} triggered`
                  : `${triggeredAlarms.length} عمل‌کرده`}
              </span>
              <span className={telegramStatus?.configured ? 'text-emerald-500 font-semibold' : 'text-amber-500'}>
                {telegramStatus?.configured
                  ? lang === 'en'
                    ? 'Bot Connected'
                    : 'ربات متصل'
                  : lang === 'en'
                    ? 'Bot Pending'
                    : 'ربات غیرمتصل'}
              </span>
            </div>
          </button>

          {/* 3. Scenarios KPI */}
          <button
            type="button"
            onClick={() => onNavigateTab('scenarios')}
            className="text-start rounded-xl bg-slate-50/90 dark:bg-[#0D0E12] border border-slate-200/80 dark:border-white/[0.06] hover:border-indigo-500/40 p-3.5 transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-500 dark:text-[#8E8E93]">
                {lang === 'en' ? 'Trade Scenarios' : 'سناریوهای معاملاتی'}
              </span>
              <GitBranch className="w-4 h-4 text-violet-500" />
            </div>
            <div className="font-mono-num text-lg font-extrabold text-slate-950 dark:text-[#F4F4F5] tabular-nums">
              {watchingScenarios.length}{' '}
              <span className="text-xs font-normal text-slate-400">
                {lang === 'en' ? 'open plans' : 'برنامه فعال'}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#8E8E93]">
              {lang === 'en'
                ? `${scenarios.length} total If-Then plans`
                : `${scenarios.length} سناریوی ثبت‌شده`}
            </div>
          </button>

          {/* 4. Macro Pulse KPI */}
          <button
            type="button"
            onClick={() => onNavigateTab('news')}
            className="text-start rounded-xl bg-slate-50/90 dark:bg-[#0D0E12] border border-slate-200/80 dark:border-white/[0.06] hover:border-indigo-500/40 p-3.5 transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-500 dark:text-[#8E8E93]">
                {lang === 'en' ? 'Next US High-Impact' : 'رویداد مهم بعدی آمریکا'}
              </span>
              <Flame className="w-4 h-4 text-rose-500" />
            </div>
            <div className="font-mono-num text-base font-extrabold text-slate-950 dark:text-[#F4F4F5] tabular-nums truncate" dir="ltr">
              {nextHighEvent
                ? formatCountdownMs(nextHighEvent.timestampMs - nowMs, lang)
                : fedIndicator?.valueDisplay ?? '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-[#8E8E93] truncate">
              {nextHighEvent
                ? `${lang === 'en' ? nextHighEvent.title : nextHighEvent.titleFa}`
                : lang === 'en'
                  ? 'View Fed Rate & CPI'
                  : 'مشاهده نرخ بهره و تورم'}
            </div>
          </button>
        </div>
      </section>

      {/* Quick Navigation Launcher Grid */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {quickNavCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigateTab(card.id)}
              className="group text-start rounded-xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] hover:border-indigo-500/40 p-3 transition-all cursor-pointer flex items-start gap-2.5"
            >
              <div
                className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${card.accent}`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-slate-900 dark:text-[#F4F4F5] truncate">
                    {lang === 'en' ? card.en : card.fa}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-500 shrink-0 rtl:rotate-180" />
                </div>
                <p className="text-[10px] text-slate-500 dark:text-[#8E8E93] truncate mt-0.5">
                  {lang === 'en' ? card.descEn : card.descFa}
                </p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Watchlist Live Tickers */}
      <section className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-indigo-500" />
            <h2 className="text-sm font-bold text-slate-950 dark:text-[#F4F4F5]">
              {lang === 'en' ? 'Watchlist Live Market' : 'نبض لحظه‌ای ارزهای واچ‌لیست'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('watchlist')}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
          >
            {lang === 'en' ? 'Open Watchlist' : 'مشاهده کامل واچ‌لیست'}
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {watchlistDisplay.map((asset) => {
            const tk = tickerMap.get(asset.symbol);
            const chg = tk?.change24h ?? 0;
            const coinAlarms = activeAlarms.filter((a) => a.symbol === asset.symbol).length;
            return (
              <button
                key={asset.symbol}
                type="button"
                onClick={() => onSelectSymbolAndChart(asset.symbol)}
                className="text-start rounded-xl bg-slate-50/90 dark:bg-[#0D0E12] border border-slate-200/80 dark:border-white/[0.06] hover:border-indigo-500/40 p-3 transition-colors cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CoinBadge baseAsset={asset.baseAsset} size="xs" />
                    <span className="font-display text-xs font-bold text-slate-900 dark:text-zinc-100 truncate">
                      {asset.baseAsset}
                    </span>
                  </div>
                  {coinAlarms > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-mono-num text-[10px] font-bold">
                      {coinAlarms} 🔔
                    </span>
                  )}
                </div>

                <div className="flex items-baseline justify-between gap-1" dir="ltr">
                  <span className="font-mono-num text-sm font-bold text-slate-950 dark:text-[#F4F4F5] tabular-nums">
                    {tk ? `$${formatPrice(tk.price)}` : '—'}
                  </span>
                  {tk && (
                    <span
                      className={`inline-flex items-center text-[11px] font-mono-num font-bold ${
                        chg >= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {chg >= 0 ? (
                        <ArrowUpRight className="w-3 h-3" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3" />
                      )}
                      {Math.abs(chg).toFixed(2)}%
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Bottom Two Columns: Active Alarms & Macro/Scenarios */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Active Alarms Snapshot */}
        <section className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-500" />
              <h2 className="text-sm font-bold text-slate-950 dark:text-[#F4F4F5]">
                {lang === 'en' ? 'Active Alarms' : 'آلارم‌های فعال اخیر'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('alarms')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
            >
              {lang === 'en' ? 'Manage all' : 'مدیریت همه'}
            </button>
          </div>

          {activeAlarms.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
                {lang === 'en'
                  ? 'No active alarms right now.'
                  : 'در حال حاضر آلارم فعالی ندارید.'}
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab('workspace')}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
              >
                {lang === 'en' ? 'Set Alarm on Chart' : 'ثبت آلارم روی چارت'}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {activeAlarms.slice(0, 5).map((al) => {
                const live = tickerMap.get(al.symbol)?.price;
                const distPct =
                  live && live > 0 && al.targetPrice > 0
                    ? ((al.targetPrice - live) / live) * 100
                    : null;
                return (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() =>
                      onSelectSymbolAndChart(al.symbol, al.confirmTimeframe ?? al.createdTimeframe)
                    }
                    className="w-full text-start rounded-xl bg-slate-50/90 dark:bg-[#0D0E12] border border-slate-200/80 dark:border-white/[0.06] hover:border-indigo-500/40 px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CoinBadge baseAsset={al.baseAsset} size="xs" />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-zinc-100">
                          {al.baseAsset}/USDT{' '}
                          <span className="text-[10px] font-normal text-slate-400">
                            {al.triggerMode === 'candle_close'
                              ? lang === 'fa'
                                ? `(${al.confirmTimeframe ?? '1h'} کلوز کندل)`
                                : `(${al.confirmTimeframe ?? '1h'} Close)`
                              : lang === 'fa'
                                ? al.condition === 'above'
                                  ? 'بالاتر از'
                                  : al.condition === 'below'
                                    ? 'پایین‌تر از'
                                    : 'عبور'
                                : al.condition}
                          </span>
                        </div>
                        {al.note && (
                          <div className="text-[11px] text-slate-500 dark:text-[#8E8E93] truncate">
                            {al.note}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="text-end shrink-0" dir="ltr">
                      <div className="font-mono-num text-xs font-bold text-slate-900 dark:text-zinc-100 tabular-nums">
                        {al.triggerMode === 'candle_close'
                          ? al.confirmTimeframe ?? '1h'
                          : `$${formatPrice(al.targetPrice)}`}
                      </div>
                      {distPct !== null && al.triggerMode !== 'candle_close' && (
                        <div
                          className={`text-[10px] font-mono-num ${
                            distPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                          }`}
                        >
                          {distPct >= 0 ? '+' : ''}
                          {distPct.toFixed(2)}%
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {logs.length > 0 && (
            <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between text-[11px] text-slate-500 dark:text-[#8E8E93]">
              <span className="inline-flex items-center gap-1 truncate max-w-[90%]">
                <Send className="w-3 h-3 text-sky-500 shrink-0" />
                {lang === 'en' ? 'Last Telegram log:' : 'آخرین پیام تلگرام:'}{' '}
                <strong className="text-slate-700 dark:text-zinc-300">{logs[0].baseAsset}</strong>
              </span>
            </div>
          )}
        </section>

        {/* US Macro Summary + Scenarios */}
        <section className="rounded-2xl bg-white/95 dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-4 space-y-4">
          {/* Mini US Macro Row */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-indigo-500" />
                <h2 className="text-sm font-bold text-slate-950 dark:text-[#F4F4F5]">
                  {lang === 'en' ? 'US Macro Indicators' : 'شاخص‌های کلان آمریکا'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('news')}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
              >
                {lang === 'en' ? 'Calendar & News' : 'تقویم و اخبار'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" dir="ltr">
              {(macro?.indicators ?? []).slice(0, 4).map((ind) => (
                <button
                  key={ind.id}
                  type="button"
                  onClick={() => onNavigateTab('news')}
                  className="text-left rounded-xl bg-slate-50/90 dark:bg-[#0D0E12] border border-slate-200/80 dark:border-white/[0.06] hover:border-indigo-500/40 p-2.5 cursor-pointer"
                >
                  <div className="text-[10px] text-slate-400 truncate">
                    {ind.id === 'fed_rate'
                      ? lang === 'en'
                        ? 'Fed Rate'
                        : 'نرخ بهره فدرال'
                      : ind.id === 'cpi'
                        ? lang === 'en'
                          ? 'US CPI'
                          : 'تورم CPI آمریکا'
                        : ind.id === 'ppi'
                          ? lang === 'en'
                            ? 'US PPI'
                            : 'تورم تولیدکننده PPI'
                          : lang === 'en'
                            ? 'Unemployment'
                            : 'نرخ بیکاری آمریکا'}
                  </div>
                  <div className="font-mono-num text-xs font-bold text-slate-900 dark:text-zinc-100 mt-0.5 truncate">
                    {ind.valueDisplay}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Active Scenarios Preview */}
          <div className="space-y-2.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-violet-500" />
                <h2 className="text-sm font-bold text-slate-950 dark:text-[#F4F4F5]">
                  {lang === 'en' ? 'Active Trade Scenarios' : 'سناریوهای آماده ترید'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('scenarios')}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
              >
                {lang === 'en' ? 'All scenarios' : 'همه سناریوها'}
              </button>
            </div>

            {watchingScenarios.length === 0 ? (
              <div className="py-4 text-center space-y-2">
                <p className="text-xs text-slate-500 dark:text-[#8E8E93]">
                  {lang === 'en'
                    ? 'No active scenarios planned yet.'
                    : 'هنوز سناریویی برای ترید ننوشته‌اید.'}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateTab('scenarios')}
                  className="px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-semibold cursor-pointer"
                >
                  {lang === 'en' ? 'Create Scenario' : 'ساخت سناریوی جدید'}
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {watchingScenarios.slice(0, 3).map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => onNavigateTab('scenarios')}
                    className="w-full text-start rounded-xl bg-slate-50/90 dark:bg-[#0D0E12] border border-slate-200/80 dark:border-white/[0.06] hover:border-indigo-500/40 px-3 py-2 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-violet-500/12 border border-violet-500/25 text-violet-600 dark:text-violet-300 flex items-center justify-center shrink-0">
                        <GitBranch className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-zinc-100 truncate">
                          {sc.title}
                        </div>
                        {sc.ifCondition && (
                          <div className="text-[11px] text-slate-500 dark:text-[#8E8E93] truncate">
                            {sc.ifCondition}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0" dir="ltr">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          sc.direction === 'long'
                            ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                            : 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                        }`}
                      >
                        {lang === 'fa'
                          ? sc.direction === 'long'
                            ? 'لانگ'
                            : 'شورت'
                          : sc.direction.toUpperCase()}
                      </span>
                      {sc.entryPrice && (
                        <span className="font-mono-num text-[11px] font-semibold text-slate-700 dark:text-zinc-300">
                          ${formatPrice(sc.entryPrice)}
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export default memo(HomeView);
