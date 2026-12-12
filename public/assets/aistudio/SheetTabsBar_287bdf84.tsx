import { BarChart3, Calculator, Coins, Lock, Settings } from 'lucide-react';
import { ExcelMode, SheetTab } from '../types/trade';
import { AppLang, CRYPTO_LABELS } from '../utils/cryptoI18n';
import { formatSignedUsd, formatUsd } from '../utils/tradeCalculations';

interface SheetTabsBarProps {
  activeSheet: SheetTab;
  onSelectSheet: (sheet: SheetTab) => void;
  excelMode: ExcelMode;
  initialBalance: number;
  totalRows: number;
  totalNetPnl: number;
  lang: AppLang;
  isAdminUnlocked?: boolean;
}

export function SheetTabsBar({
  activeSheet,
  onSelectSheet,
  excelMode,
  initialBalance,
  totalRows,
  totalNetPnl,
  lang,
  isAdminUnlocked = false,
}: SheetTabsBarProps) {
  const t = CRYPTO_LABELS[lang];
  const modeLabel =
    excelMode === 'live'
      ? t.modeLive
      : excelMode === 'backtest'
        ? t.modeBacktest
        : t.modeForward;
  const currentBalance = initialBalance + totalNetPnl;

  const tabs: { id: SheetTab; label: string; icon: typeof Coins }[] = [
    { id: 'crypto', label: t.navCryptoShort, icon: Coins },
    { id: 'analytics', label: t.navAnalytics, icon: BarChart3 },
    { id: 'calculator', label: t.navCalculator, icon: Calculator },
    { id: 'settings', label: t.navSettings, icon: Settings },
  ];

  return (
    <footer
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className="bg-slate-50 dark:bg-[#0B0B0D] px-3 md:px-6 pt-1.5 pb-[max(0.65rem,calc(env(safe-area-inset-bottom,0px)+var(--tg-safe-bottom)))] shrink-0 select-none lg:grid lg:grid-cols-[1fr_auto_1fr] lg:items-center lg:gap-4"
    >
      <div className="hidden lg:flex items-center gap-2.5 text-xs text-slate-600 dark:text-zinc-400 whitespace-nowrap">
        <span className="font-semibold text-slate-800 dark:text-zinc-200">
          {modeLabel}
        </span>
        <span aria-hidden="true">·</span>
        <span className="tabular-nums">
          {totalRows} {t.rowsWord}
        </span>
      </div>

      <nav
        aria-label="Workbook sheets"
        className="mx-auto w-full max-w-[490px] lg:w-[490px] rounded-full p-1.5 grid grid-cols-4 gap-1 bg-white/95 dark:bg-[#17171B] border border-slate-200/90 dark:border-white/[0.08] shadow-[0_8px_24px_rgba(15,23,42,0.08)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeSheet === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectSheet(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] px-2 py-1.5 rounded-full transition-colors duration-150 cursor-pointer whitespace-nowrap overflow-hidden focus-visible:outline-2 focus-visible:outline-amber-400 ${
                active
                  ? 'bg-slate-900 dark:bg-[#2B2B30] text-[#EBD090] dark:text-[#E6C884]'
                  : 'text-slate-500 dark:text-[#8E8E93] hover:text-slate-800 dark:hover:text-zinc-200 hover:bg-slate-100/70 dark:hover:bg-white/[0.04]'
              }`}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.9} aria-hidden="true" />
                {tab.id === 'settings' && !isAdminUnlocked && (
                  <Lock
                    className={`w-2.5 h-2.5 absolute -top-0.5 -end-2 ${
                      active ? 'text-[#E6C884]' : 'text-amber-500 dark:text-amber-400/85'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </span>
              <span className="text-[11px] font-medium leading-tight whitespace-nowrap truncate max-w-full">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>

      <div className="hidden lg:flex items-center justify-end gap-2.5 text-xs text-slate-600 dark:text-zinc-400 whitespace-nowrap">
        <span>
          {t.balanceShort}{' '}
          <strong dir="ltr" className="font-mono-num text-slate-800 dark:text-zinc-200">
            {formatUsd(currentBalance)}
          </strong>
        </span>
        <span aria-hidden="true">·</span>
        <span>
          {t.netPnlShort}{' '}
          <strong
            dir="ltr"
            className={`font-mono-num inline-block ${
              totalNetPnl > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : totalNetPnl < 0
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-slate-700 dark:text-zinc-300'
            }`}
          >
            {formatSignedUsd(totalNetPnl)}
          </strong>
        </span>
      </div>
    </footer>
  );
}
