import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Globe,
  KeyRound,
  Lock,
  Moon,
  PlayCircle,
  RotateCcw,
  Settings as SettingsIcon,
  ShieldCheck,
  Sun,
  Table2,
  Unlock,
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
import { TelegramSettingsSection } from './TelegramSettingsSection';

interface SettingsSheetProps {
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
  adminToken: string | null;
  onSetAdminToken: (token: string | null) => void;
}

export function SettingsSheet({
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
  adminToken,
  onSetAdminToken,
}: SettingsSheetProps) {
  const t = CRYPTO_LABELS[lang];
  const [adminStatus, setAdminStatus] = useState<{
    configured: boolean;
    envManaged: boolean;
    unlocked: boolean;
  } | null>(null);
  const [lockPassword, setLockPassword] = useState('');
  const [lockConfirm, setLockConfirm] = useState('');
  const [lockBusy, setLockBusy] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);

  const [showChangePass, setShowChangePass] = useState(false);
  const [curPassInput, setCurPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [changePassMsg, setChangePassMsg] = useState<string | null>(null);
  const [changePassErr, setChangePassErr] = useState<string | null>(null);

  const [balanceInputs, setBalanceInputs] = useState<Record<ExcelMode, string>>({
    live: String(settings.initialBalanceByMode.live),
    backtest: String(settings.initialBalanceByMode.backtest),
    forward: String(settings.initialBalanceByMode.forward),
  });
  const [savedFlag, setSavedFlag] = useState(false);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    void fetch('/api/admin/status', {
      headers: adminToken ? { Authorization: `Bearer ${adminToken}` } : {},
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setAdminStatus(data);
        if (adminToken && !data.unlocked) {
          onSetAdminToken(null);
        }
      })
      .catch(() => {
        if (active) {
          setAdminStatus({ configured: true, envManaged: false, unlocked: false });
        }
      });
    return () => {
      active = false;
    };
  }, [adminToken, onSetAdminToken]);

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLockError(null);
    if (lockPassword.trim().length < 6) {
      setLockError(t.adminMinLen);
      return;
    }
    if (lockPassword !== lockConfirm) {
      setLockError(t.adminMismatch);
      return;
    }
    setLockBusy(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: lockPassword }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.token) {
        setLockError(data.error ?? 'Failed to set admin password');
        return;
      }
      setLockPassword('');
      setLockConfirm('');
      onSetAdminToken(data.token);
    } catch {
      setLockError('Network error');
    } finally {
      setLockBusy(false);
    }
  };

  const handleUnlockAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLockError(null);
    if (!lockPassword) return;
    setLockBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: lockPassword }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.token) {
        setLockError(data.error ?? 'Incorrect admin password');
        return;
      }
      setLockPassword('');
      onSetAdminToken(data.token);
    } catch {
      setLockError('Network error');
    } finally {
      setLockBusy(false);
    }
  };

  const handleLockNow = async () => {
    const token = adminToken;
    onSetAdminToken(null);
    if (token) {
      await fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangePassErr(null);
    setChangePassMsg(null);
    if (!adminToken) return;
    if (newPassInput.trim().length < 6) {
      setChangePassErr(t.adminMinLen);
      return;
    }
    setLockBusy(true);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          currentPassword: curPassInput,
          newPassword: newPassInput,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.token) {
        setChangePassErr(data.error ?? 'Could not update password');
        return;
      }
      setCurPassInput('');
      setNewPassInput('');
      onSetAdminToken(data.token);
      setChangePassMsg(t.adminPassChanged);
      window.setTimeout(() => {
        setChangePassMsg(null);
        setShowChangePass(false);
      }, 1800);
    } catch {
      setChangePassErr('Network error');
    } finally {
      setLockBusy(false);
    }
  };

  const activeSectionLabel =
    excelMode === 'live'
      ? t.modeLive
      : excelMode === 'backtest'
        ? t.modeBacktest
        : t.modeForward;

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

  useEffect(() => {
    setBalanceInputs({
      live: String(settings.initialBalanceByMode.live),
      backtest: String(settings.initialBalanceByMode.backtest),
      forward: String(settings.initialBalanceByMode.forward),
    });
  }, [settings.initialBalanceByMode]);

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
    if (
      balanceInputs.live.trim() === '' ||
      balanceInputs.backtest.trim() === '' ||
      balanceInputs.forward.trim() === '' ||
      !Number.isFinite(parsedLive) ||
      parsedLive < 0 ||
      !Number.isFinite(parsedBacktest) ||
      parsedBacktest < 0 ||
      !Number.isFinite(parsedForward) ||
      parsedForward < 0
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
      },
    });
    setSavedFlag(true);
    window.setTimeout(() => setSavedFlag(false), 1800);
  };

  const isUnlocked = Boolean(adminToken && adminStatus?.unlocked);

  if (!isUnlocked) {
    const needsSetup = adminStatus !== null && !adminStatus.configured;
    return (
      <div
        dir={lang === 'fa' ? 'rtl' : 'ltr'}
        className="flex-1 overflow-y-auto bg-slate-50 dark:bg-[#0B0B0D] text-slate-900 dark:text-slate-100 flex items-center justify-center p-4"
      >
        <div className="w-full max-w-md bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] rounded-lg p-6 space-y-5 shadow-xl">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-md bg-violet-600/15 border border-violet-300 dark:border-violet-500/30 flex items-center justify-center text-violet-600 dark:text-violet-400 shrink-0">
              <Lock className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {needsSetup ? t.adminSetupTitle : t.adminLockTitle}
              </h1>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1 leading-relaxed">
                {needsSetup ? t.adminSetupDesc : t.adminLockDesc}
              </p>
            </div>
          </div>

          {adminStatus === null ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-zinc-400">
              ...
            </div>
          ) : needsSetup ? (
            <form onSubmit={handleSetupAdmin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  {t.adminPasswordLabel}
                </label>
                <input
                  dir="ltr"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={lockPassword}
                  onChange={(e) => setLockPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm font-mono-num bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] rounded-md text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-violet-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  {t.adminConfirmLabel}
                </label>
                <input
                  dir="ltr"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={lockConfirm}
                  onChange={(e) => setLockConfirm(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm font-mono-num bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] rounded-md text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-violet-500"
                />
              </div>

              {lockError && (
                <div className="px-3 py-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-md text-xs text-rose-700 dark:text-rose-300">
                  {lockError}
                </div>
              )}

              <button
                type="submit"
                disabled={lockBusy}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>{t.adminSetupBtn}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleUnlockAdmin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-zinc-300 mb-1.5">
                  {t.adminPasswordLabel}
                </label>
                <input
                  dir="ltr"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={lockPassword}
                  onChange={(e) => setLockPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 text-sm font-mono-num bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] rounded-md text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-violet-500"
                />
              </div>

              {lockError && (
                <div className="px-3 py-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-md text-xs text-rose-700 dark:text-rose-300">
                  {lockError}
                </div>
              )}

              <button
                type="submit"
                disabled={lockBusy || !lockPassword}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 disabled:opacity-50 rounded-md transition-colors cursor-pointer"
              >
                <Unlock className="w-4 h-4" aria-hidden="true" />
                <span>{t.adminUnlockBtn}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      dir={lang === 'fa' ? 'rtl' : 'ltr'}
      className="flex-1 overflow-y-auto bg-slate-50 dark:bg-[#0B0B0D] text-slate-900 dark:text-slate-100"
    >
      <div className="max-w-3xl mx-auto p-4 md:p-8 space-y-6">
        {/* Page Header + Admin Lock Controls */}
        <div className="border-b border-slate-200 dark:border-[#24242A] pb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-violet-600/10 dark:bg-violet-500/15 border border-violet-200 dark:border-violet-500/30 flex items-center justify-center text-violet-600 dark:text-violet-400 shrink-0">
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

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-md">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.adminUnlockedBadge}</span>
            </span>

            {!adminStatus?.envManaged && (
              <button
                type="button"
                onClick={() => setShowChangePass((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-zinc-200 bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] hover:bg-slate-100 dark:hover:bg-[#1A1A20] rounded-md cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.adminChangePassTitle}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handleLockNow()}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 bg-white dark:bg-[#121216] border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-md cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.adminLockBtn}</span>
            </button>
          </div>
        </div>

        {showChangePass && !adminStatus?.envManaged && (
          <form
            onSubmit={handleChangePassword}
            className="bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] p-4 rounded-md space-y-3"
          >
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t.adminChangePassTitle}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                dir="ltr"
                type="password"
                autoComplete="current-password"
                required
                placeholder={t.adminCurrentPass}
                value={curPassInput}
                onChange={(e) => setCurPassInput(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono-num bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] rounded-md"
              />
              <input
                dir="ltr"
                type="password"
                autoComplete="new-password"
                required
                placeholder={t.adminNewPass}
                value={newPassInput}
                onChange={(e) => setNewPassInput(e.target.value)}
                className="px-3 py-1.5 text-xs font-mono-num bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] rounded-md"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={lockBusy}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-md cursor-pointer"
              >
                {t.adminChangePassBtn}
              </button>
              {changePassMsg && (
                <span className="text-xs text-emerald-600 dark:text-emerald-400">
                  {changePassMsg}
                </span>
              )}
              {changePassErr && (
                <span className="text-xs text-rose-600 dark:text-rose-400">
                  {changePassErr}
                </span>
              )}
            </div>
          </form>
        )}

        {/* Telegram Bot Connection & Control */}
        <TelegramSettingsSection
          excelMode={excelMode}
          lang={lang}
          adminToken={adminToken!}
          onSessionExpired={() => onSetAdminToken(null)}
        />

        {/* Appearance: Dark / Light Mode */}
        <section className="bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.settingsAppearance}
              </h2>
              <p className="text-xs text-slate-500 dark:text-zinc-400 mt-0.5">
                {t.settingsThemeDesc}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onSetDark(true)}
              className={`flex items-center justify-between px-4 py-3 border rounded-md transition-colors cursor-pointer ${
                isDark
                  ? 'bg-violet-600/10 border-violet-600 dark:border-violet-500 text-violet-700 dark:text-violet-300'
                  : 'bg-slate-50 dark:bg-[#0B0B0D] border-slate-200 dark:border-[#24242A] text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#18181E]'
              }`}
            >
              <span className="flex items-center gap-2.5 text-xs font-semibold">
                <Moon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t.settingsDarkMode}</span>
              </span>
              {isDark && (
                <Check className="w-4 h-4 text-violet-500 shrink-0" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onSetDark(false)}
              className={`flex items-center justify-between px-4 py-3 border rounded-md transition-colors cursor-pointer ${
                !isDark
                  ? 'bg-violet-600/10 border-violet-600 text-violet-700'
                  : 'bg-slate-50 dark:bg-[#0B0B0D] border-slate-200 dark:border-[#24242A] text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#18181E]'
              }`}
            >
              <span className="flex items-center gap-2.5 text-xs font-semibold">
                <Sun className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{t.settingsLightMode}</span>
              </span>
              {!isDark && (
                <Check className="w-4 h-4 text-violet-600 shrink-0" aria-hidden="true" />
              )}
            </button>
          </div>
        </section>

        {/* Language: English / Persian */}
        <section className="bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] p-5 space-y-4">
          <div className="flex items-start gap-2.5">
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onChangeLang('en')}
              className={`flex items-center justify-between px-4 py-3 border rounded-md transition-colors cursor-pointer ${
                lang === 'en'
                  ? 'bg-violet-600/10 border-violet-600 dark:border-violet-500 text-violet-700 dark:text-violet-300'
                  : 'bg-slate-50 dark:bg-[#0B0B0D] border-slate-200 dark:border-[#24242A] text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#18181E]'
              }`}
            >
              <span className="text-xs font-semibold">{t.settingsEnglish}</span>
              {lang === 'en' && (
                <Check className="w-4 h-4 text-violet-500 shrink-0" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onChangeLang('fa')}
              className={`flex items-center justify-between px-4 py-3 border rounded-md transition-colors cursor-pointer ${
                lang === 'fa'
                  ? 'bg-violet-600/10 border-violet-600 dark:border-violet-500 text-violet-700 dark:text-violet-300'
                  : 'bg-slate-50 dark:bg-[#0B0B0D] border-slate-200 dark:border-[#24242A] text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-[#18181E]'
              }`}
            >
              <span className="text-xs font-semibold">{t.settingsPersian}</span>
              {lang === 'fa' && (
                <Check className="w-4 h-4 text-violet-500 shrink-0" aria-hidden="true" />
              )}
            </button>
          </div>
        </section>

        {/* Account Capital */}
        <section className="bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] p-5 space-y-4">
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  { id: 'live', label: t.modeLive, icon: Table2 },
                  { id: 'backtest', label: t.modeBacktest, icon: FlaskConical },
                  { id: 'forward', label: t.modeForward, icon: PlayCircle },
                ] as const
              ).map((sec) => {
                const Icon = sec.icon;
                const isCurrent = excelMode === sec.id;
                return (
                  <div
                    key={sec.id}
                    className={`p-3 border rounded-md transition-colors ${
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
                      type="number"
                      step="any"
                      min="0"
                      dir="ltr"
                      value={balanceInputs[sec.id]}
                      onChange={(e) =>
                        setBalanceInputs((prev) => ({
                          ...prev,
                          [sec.id]: e.target.value,
                        }))
                      }
                      className="w-full px-3 py-2 text-sm font-mono-num bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] rounded-md text-slate-900 dark:text-slate-100 focus:outline-2 focus:outline-violet-500"
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 rounded-md transition-colors cursor-pointer"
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
        <section className="bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] p-5 space-y-4">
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
            <div className="flex flex-wrap items-center p-0.5 bg-slate-100 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] rounded-md">
              {(
                [
                  { id: 'live', label: t.modeLive },
                  { id: 'backtest', label: t.modeBacktest },
                  { id: 'forward', label: t.modeForward },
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
                  className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] hover:bg-slate-100 dark:hover:bg-[#1A1A20] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                      : 'forward-test-trades.xlsx';
                void exportCryptoTradesToXlsx(rows, name, activeSectionLabel);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-violet-700 dark:text-violet-400 bg-slate-50 dark:bg-[#0B0B0D] border border-violet-200 dark:border-violet-900/70 hover:bg-violet-50 dark:hover:bg-violet-950/30 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
                      : 'forward-test-trades.csv';
                exportCryptoTradesToCsv(rows, name);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-[#0B0B0D] border border-slate-200 dark:border-[#24242A] hover:bg-slate-100 dark:hover:bg-[#1A1A20] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
            <div className="px-3 py-2 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-md text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between">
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

        {/* Data Reset */}
        <section className="bg-white dark:bg-[#121216] border border-slate-200 dark:border-[#24242A] p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {t.settingsData}
              </h2>
              <span className="px-2 py-0.5 text-[11px] font-semibold bg-violet-600/10 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800/60 rounded-sm">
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
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 bg-white dark:bg-[#0B0B0D] border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-md transition-colors cursor-pointer"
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
                className="px-2.5 py-1.5 font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-md cursor-pointer"
              >
                {t.yes}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1.5 text-slate-600 dark:text-zinc-400 border border-slate-200 dark:border-[#24242A] rounded-md cursor-pointer"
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
