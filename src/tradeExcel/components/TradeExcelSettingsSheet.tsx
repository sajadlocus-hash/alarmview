import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  Check,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Globe,
  Moon,
  PlayCircle,
  RotateCcw,
  Settings as SettingsIcon,
  Sun,
  Table2,
  Upload,
  Wallet,
} from 'lucide-react';
import { CryptoTradeRow } from '../types/cryptoTrade';
import { ExcelMode, WorkbookSettings } from '../types/trade';
import {
  exportCryptoTradesToCsv,
  exportCryptoTradesToXlsx,
} from '../utils/cryptoExcelIO';
import { AppLang, CRYPTO_LABELS } from '../utils/cryptoI18n';

interface TradeExcelSettingsSheetProps {
  rows: CryptoTradeRow[];
  excelMode: ExcelMode;
  onChangeMode: (mode: ExcelMode) => void;
  modeCounts: Record<ExcelMode, number>;
  isDark: boolean;
  onSetDark: (dark: boolean) => void;
  lang: AppLang;
  onChangeLang: (lang: AppLang) => void;
  settings: WorkbookSettings;
  onUpdateSettings: (patch: Partial<WorkbookSettings>) => void;
  onImportFile: (file: File) => Promise<number>;
  onResetSample: () => void;
}

export function TradeExcelSettingsSheet({
  rows,
  excelMode,
  onChangeMode,
  modeCounts,
  isDark,
  onSetDark,
  lang,
  onChangeLang,
  settings,
  onUpdateSettings,
  onImportFile,
  onResetSample,
}: TradeExcelSettingsSheetProps) {
  const t = CRYPTO_LABELS[lang];
  const [balanceInputs, setBalanceInputs] = useState<Record<ExcelMode, string>>({
    live: String(settings.initialBalanceByMode.live),
    backtest: String(settings.initialBalanceByMode.backtest),
    forward: String(settings.initialBalanceByMode.forward),
    prop: String(settings.initialBalanceByMode.prop),
  });
  const [savedFlag, setSavedFlag] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const activeSectionLabel =
    excelMode === 'live'
      ? t.modeLive
      : excelMode === 'backtest'
        ? t.modeBacktest
        : excelMode === 'forward'
          ? t.modeForward
          : t.modeProp;

  useEffect(() => {
    setBalanceInputs({
      live: String(settings.initialBalanceByMode.live),
      backtest: String(settings.initialBalanceByMode.backtest),
      forward: String(settings.initialBalanceByMode.forward),
      prop: String(settings.initialBalanceByMode.prop),
    });
  }, [settings.initialBalanceByMode]);

  const handleImportChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setImportError(null);
    setImportSuccess(false);
    try {
      const count = await onImportFile(f);
      if (count <= 0) {
        setImportError(t.importError);
        return;
      }
      setImportSuccess(true);
      window.setTimeout(() => setImportSuccess(false), 2500);
    } catch {
      setImportError(t.importError);
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveBalance = (e: React.FormEvent) => {
    e.preventDefault();
    setBalanceError(null);
    const parseBalance = (raw: string) =>
      Number(
        raw
          .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
          .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
          .replace(/[٫,٬$\s]/g, (ch) => (ch === '٫' ? '.' : ''))
          .trim()
      );
    const parsedLive = parseBalance(balanceInputs.live);
    const parsedBacktest = parseBalance(balanceInputs.backtest);
    const parsedForward = parseBalance(balanceInputs.forward);
    const parsedProp = parseBalance(balanceInputs.prop);
    if (
      balanceInputs.live.trim() === '' ||
      balanceInputs.backtest.trim() === '' ||
      balanceInputs.forward.trim() === '' ||
      balanceInputs.prop.trim() === '' ||
      !Number.isFinite(parsedLive) ||
      parsedLive < 0 ||
      !Number.isFinite(parsedBacktest) ||
      parsedBacktest < 0 ||
      !Number.isFinite(parsedForward) ||
      parsedForward < 0 ||
      !Number.isFinite(parsedProp) ||
      parsedProp < 0
    ) {
      setBalanceError(t.settingsBalanceError);
      return;
    }
    onUpdateSettings({
      initialBalance: parsedLive,
      initialBalanceByMode: {
        live: parsedLive,
        backtest: parsedBacktest,
        forward: parsedForward,
        prop: parsedProp,
      },
    });
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 1800);
  };

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className="flex-1 overflow-y-auto bg-[#F8FAFC] dark:bg-[#000000] text-slate-900 dark:text-slate-100"
    >
      <div className="max-w-3xl mx-auto p-4 md:p-8 space-y-5">
        {/* Page Header */}
        <div className="border-b border-slate-200 dark:border-[#24242A] pb-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-violet-600/10 dark:bg-violet-500/15 border border-violet-200 dark:border-violet-500/30 flex items-center justify-center text-violet-600 dark:text-violet-400 shrink-0">
            <SettingsIcon className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t.settingsTitle}
            </h1>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              {t.settingsSubtitle}
            </p>
          </div>
        </div>

        {/* Account Capital */}
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-5 space-y-4">
          <div className="flex items-start gap-2.5">
            <Wallet className="w-4 h-4 text-violet-600 dark:text-violet-400 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.settingsAccount}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {t.settingsAccountDesc}
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveBalance} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(
                [
                  { id: 'live', label: t.modeLive, icon: Table2 },
                  { id: 'backtest', label: t.modeBacktest, icon: FlaskConical },
                  { id: 'forward', label: t.modeForward, icon: PlayCircle },
                  { id: 'prop', label: t.modeProp, icon: Award },
                ] as const
              ).map((sec) => {
                const Icon = sec.icon;
                const isCurrent = excelMode === sec.id;
                return (
                  <div
                    key={sec.id}
                    className={`p-3 border rounded-xl transition-colors ${
                      isCurrent
                        ? 'bg-violet-500/5 border-violet-500/50'
                        : 'bg-slate-50 dark:bg-[#0B0B0D] border-slate-200 dark:border-[#24242A]'
                    }`}
                  >
                    <label
                      htmlFor={`balance-input-${sec.id}`}
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-200 mb-2"
                    >
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isCurrent
                            ? 'text-violet-600 dark:text-violet-400'
                            : 'text-slate-500 dark:text-zinc-400'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{sec.label} ($)</span>
                    </label>
                    <input
                      id={`balance-input-${sec.id}`}
                      type="text"
                      inputMode="decimal"
                      dir="ltr"
                      value={balanceInputs[sec.id]}
                      onChange={(e) =>
                        setBalanceInputs((prev) => ({
                          ...prev,
                          [sec.id]: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono-num bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] rounded-lg text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-violet-500"
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-lg transition-colors cursor-pointer"
              >
                {t.settingsApplyBalance}
              </button>

              {savedFlag && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.settingsSaved}</span>
                </span>
              )}

              {balanceError && (
                <span className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {balanceError}
                </span>
              )}
            </div>
          </form>
        </section>

        {/* Import & Export */}
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t.settingsImportExport}
            </h2>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
              {t.settingsImportExportDesc}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
              {t.settingsTargetSection}
            </span>
            <div className="flex flex-wrap items-center p-0.5 bg-slate-100 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] rounded-lg">
              {(
                [
                  { id: 'live', label: t.modeLive },
                  { id: 'backtest', label: t.modeBacktest },
                  { id: 'forward', label: t.modeForward },
                  { id: 'prop', label: t.modeProp },
                ] as const
              ).map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => {
                    onChangeMode(sec.id);
                    setConfirmReset(false);
                    setImportError(null);
                    setImportSuccess(false);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    excelMode === sec.id
                      ? 'bg-violet-600 text-white'
                      : 'text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200'
                  }`}
                >
                  {sec.label} ({modeCounts[sec.id]})
                </button>
              ))}
            </div>
          </div>

          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleImportChange}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] hover:bg-slate-100 dark:hover:bg-[#1A1A20] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.importBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const name =
                  excelMode === 'live'
                    ? 'trade-excel.xlsx'
                    : excelMode === 'backtest'
                      ? 'backtest-trades.xlsx'
                      : excelMode === 'forward'
                        ? 'forward-test-trades.xlsx'
                        : 'prop-trades.xlsx';
                void exportCryptoTradesToXlsx(
                  rows,
                  name,
                  activeSectionLabel,
                  settings.checklistItems,
                  lang
                );
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-violet-700 dark:text-violet-400 bg-slate-50 dark:bg-[#0B0B0D] border border-violet-200 dark:border-violet-900/70 hover:bg-violet-50 dark:hover:bg-violet-950/30 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>.xlsx</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const name =
                  excelMode === 'live'
                    ? 'trade-excel.csv'
                    : excelMode === 'backtest'
                      ? 'backtest-trades.csv'
                      : excelMode === 'forward'
                        ? 'forward-test-trades.csv'
                        : 'prop-trades.csv';
                exportCryptoTradesToCsv(
                  rows,
                  name,
                  settings.checklistItems,
                  lang
                );
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] hover:bg-slate-100 dark:hover:bg-[#1A1A20] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>.csv</span>
            </button>

            {importSuccess && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.importSuccess}</span>
              </span>
            )}
          </div>

          {importError && (
            <div className="px-3 py-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
              <span>{importError}</span>
              <button
                type="button"
                onClick={() => setImportError(null)}
                className="underline cursor-pointer"
              >
                {t.dismiss}
              </button>
            </div>
          )}
        </section>

        {/* Appearance & Language (Synced with AlarmView) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-5 space-y-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.settingsAppearance}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {t.settingsThemeDesc}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onSetDark(true)}
                className={`flex items-center justify-between px-3 py-2.5 border rounded-xl transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-violet-600/10 border-violet-600 dark:border-violet-500 text-violet-700 dark:text-violet-300'
                    : 'bg-slate-50 dark:bg-[#0B0B0D] border-slate-200 dark:border-[#24242A] text-slate-700 dark:text-zinc-300'
                }`}
              >
                <span className="flex items-center gap-2 text-xs font-semibold">
                  <Moon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.settingsDarkMode}</span>
                </span>
                {isDark && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={() => onSetDark(false)}
                className={`flex items-center justify-between px-3 py-2.5 border rounded-xl transition-colors cursor-pointer ${
                  !isDark
                    ? 'bg-violet-600/10 border-violet-600 text-violet-700'
                    : 'bg-slate-50 dark:bg-[#0B0B0D] border-slate-200 dark:border-[#24242A] text-slate-700 dark:text-zinc-300'
                }`}
              >
                <span className="flex items-center gap-2 text-xs font-semibold">
                  <Sun className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{t.settingsLightMode}</span>
                </span>
                {!isDark && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              </button>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-5 space-y-3">
            <div className="flex items-start gap-2">
              <Globe className="w-4 h-4 text-violet-600 dark:text-violet-400 mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.settingsLanguage}
                </h2>
                <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                  {t.settingsLangDesc}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onChangeLang('fa')}
                className={`flex items-center justify-between px-3 py-2.5 border rounded-xl transition-colors cursor-pointer ${
                  lang === 'fa'
                    ? 'bg-violet-600/10 border-violet-600 dark:border-violet-500 text-violet-700 dark:text-violet-300'
                    : 'bg-slate-50 dark:bg-[#0B0B0D] border-slate-200 dark:border-[#24242A] text-slate-700 dark:text-zinc-300'
                }`}
              >
                <span className="text-xs font-semibold">{t.settingsPersian}</span>
                {lang === 'fa' && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              </button>
              <button
                type="button"
                onClick={() => onChangeLang('en')}
                className={`flex items-center justify-between px-3 py-2.5 border rounded-xl transition-colors cursor-pointer ${
                  lang === 'en'
                    ? 'bg-violet-600/10 border-violet-600 dark:border-violet-500 text-violet-700 dark:text-violet-300'
                    : 'bg-slate-50 dark:bg-[#0B0B0D] border-slate-200 dark:border-[#24242A] text-slate-700 dark:text-zinc-300'
                }`}
              >
                <span className="text-xs font-semibold">{t.settingsEnglish}</span>
                {lang === 'en' && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              </button>
            </div>
          </section>
        </div>

        {/* Data Reset */}
        <section className="rounded-2xl bg-white dark:bg-[#141418] border border-slate-200/90 dark:border-white/[0.08] p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.settingsData}
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold bg-violet-600/10 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800/60 rounded-md">
                {activeSectionLabel} ({rows.length})
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
              {t.settingsDataDesc}
            </p>
          </div>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 bg-white dark:bg-[#0B0B0D] border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {excelMode === 'live' ? t.settingsResetSample : t.clearBtn}
              </span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-rose-600 dark:text-rose-400">
                {t.settingsResetConfirm}
              </span>
              <button
                type="button"
                onClick={() => {
                  onResetSample();
                  setConfirmReset(false);
                }}
                className="px-2.5 py-1.5 font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg cursor-pointer"
              >
                {t.yes}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1.5 text-slate-600 dark:text-zinc-400 border border-slate-200 dark:border-[#24242A] rounded-lg cursor-pointer"
              >
                {t.cancel}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
