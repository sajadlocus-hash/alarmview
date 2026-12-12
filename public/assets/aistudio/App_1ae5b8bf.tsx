import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Calculator,
  CandlestickChart,
  Download,
  FileSpreadsheet,
  Languages,
  MoreVertical,
  Newspaper,
  Palette,
  Plus,
  Settings2,
  ShieldCheck,
  Upload,
  Wallet,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ComputedTrade,
  FilterState,
  SheetTab,
  Trade,
  TradingAccount,
} from './types/trading';
import {
  DEFAULT_ACCOUNTS,
  SEED_TRADES_BY_ACCOUNT,
  SETUP_OPTIONS,
} from './data/seedTrades';
import {
  calculateRawTradeValues,
  computeDashboardStats,
  computeLedger,
  filterComputedTrades,
  formatCurrency,
} from './utils/calculations';
import {
  downloadExcelTemplate,
  exportTradesToCSV,
  exportWorkbookToXLSX,
  parseImportedFile,
} from './utils/excelIO';
import { formatAccountName, Lang, TEXT } from './i18n/translations';
import { auth, googleProvider } from './firebase';
import {
  type CloudUserProfile,
  deleteCloudAccount,
  deleteCloudTrades,
  ensureCloudUserInitialized,
  saveCloudAccount,
  saveCloudTrade,
  saveCloudTradesBatch,
  subscribeAccountTrades,
  subscribeUserAccounts,
  subscribeUserProfile,
  updateCloudProfileFields,
} from './services/firestoreSync';
import { TradeSpreadsheet } from './components/TradeSpreadsheet';
import { AnalyticsView } from './components/AnalyticsView';
import { CalendarView } from './components/CalendarView';
import { RiskCalculatorView } from './components/RiskCalculatorView';
import { TradeModal } from './components/TradeModal';
import { AccountModal } from './components/AccountModal';
import { AppearanceView } from './components/AppearanceView';
import { SecuritySyncView } from './components/SecuritySyncView';
import { TradingViewSection } from './components/TradingViewSection';
import { DemoExchangeView } from './components/DemoExchangeView';
import { CommunityView } from './components/CommunityView';

const STORAGE_KEYS = {
  ACCOUNTS: 'crypto_excel_accounts_v2',
  ACTIVE_ACC: 'crypto_excel_active_acc_v2',
  TRADES_MAP: 'crypto_excel_trades_v2',
  THEME: 'crypto_excel_theme_v3',
  JALALI: 'crypto_excel_jalali_v3',
  LANG: 'crypto_excel_lang_v1',
  CHECKLIST: 'crypto_excel_checklist_template_v1',
};

function readLocalCustomChecklist(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CHECKLIST);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item: { isDefault?: boolean; id?: string; label?: string }) => !item?.isDefault && item?.label)
      .map((item: { id?: string; label?: string }) => `${item.id || 'custom'}::${item.label}`);
  } catch {
    return [];
  }
}

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.LANG);
      return saved === 'fa' ? 'fa' : 'en';
    } catch {
      return 'en';
    }
  });

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.THEME);
      return saved !== 'light';
    } catch {
      return true;
    }
  });

  const [useJalali, setUseJalali] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.JALALI);
      return saved === 'true';
    } catch {
      return false;
    }
  });

  const [accounts, setAccounts] = useState<TradingAccount[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.ACCOUNTS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return DEFAULT_ACCOUNTS;
  });

  const [activeAccountId, setActiveAccountId] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEYS.ACTIVE_ACC) || DEFAULT_ACCOUNTS[0].id;
    } catch {
      return DEFAULT_ACCOUNTS[0].id;
    }
  });

  const [tradesByAccount, setTradesByAccount] = useState<Record<string, Trade[]>>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.TRADES_MAP);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch {
      // fallback
    }
    return SEED_TRADES_BY_ACCOUNT;
  });

  // Cloud Auth & Firestore State
  const [user, setUser] = useState<User | null>(null);
  const [cloudReady, setCloudReady] = useState(false);
  const [cloudProfile, setCloudProfile] = useState<CloudUserProfile | null>(null);
  const [cloudAccounts, setCloudAccounts] = useState<TradingAccount[]>([]);
  const [cloudTrades, setCloudTrades] = useState<Trade[]>([]);

  const [activeTab, setActiveTab] = useState<SheetTab>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'community' || params.get('post')) return 'community';
    } catch {
      // ignore URL parse error
    }
    return 'ledger';
  });
  const [initialCommunityPostId] = useState<string | null>(() => {
    try {
      return new URLSearchParams(window.location.search).get('post');
    } catch {
      return null;
    }
  });
  const [chartSymbolRequest, setChartSymbolRequest] = useState<{ symbol: string; nonce: number } | null>(null);
  const [navMenuOpen, setNavMenuOpen] = useState<boolean>(false);
  const navMenuRef = useRef<HTMLDivElement>(null);
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    market: 'ALL',
    direction: 'ALL',
    outcome: 'ALL',
    setup: 'ALL',
    dateFrom: '',
    dateTo: '',
  });

  const [tradeModalOpen, setTradeModalOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);
  const [prefillTrade, setPrefillTrade] = useState<Partial<Trade> | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const t = TEXT[lang];

  // Initialize Telegram Mini App viewport asynchronously only when opened inside Telegram
  useEffect(() => {
    const win = window as unknown as {
      Telegram?: { WebApp?: { ready?: () => void; expand?: () => void } };
      TelegramWebviewProxy?: unknown;
    };
    const tg = win.Telegram?.WebApp;
    if (tg) {
      tg.ready?.();
      tg.expand?.();
      return;
    }
    const isTelegramEnv =
      'TelegramWebviewProxy' in win ||
      window.location.hash.includes('tgWebApp') ||
      window.location.search.includes('tgWebApp');
    if (!isTelegramEnv) return;

    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-web-app.js';
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.onload = () => {
      win.Telegram?.WebApp?.ready?.();
      win.Telegram?.WebApp?.expand?.();
    };
    script.onerror = () => {
      // Ignore optional Telegram WebApp SDK load failure outside Telegram client
    };
    document.head.appendChild(script);
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      if (nextUser && nextUser.emailVerified) {
        setUser(nextUser);
        try {
          const ok = await ensureCloudUserInitialized(
            nextUser.uid,
            accounts,
            tradesByAccount,
            activeAccountId,
            readLocalCustomChecklist()
          );
          if (active) setCloudReady(ok);
        } catch {
          if (active) setCloudReady(false);
        }
      } else {
        setUser(null);
        setCloudReady(false);
        setCloudProfile(null);
        setCloudAccounts([]);
        setCloudTrades([]);
      }
    });
    return () => {
      active = false;
      unsub();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Automatically recover cloud sync when connectivity returns after an offline start
  useEffect(() => {
    if (!user || cloudReady) return;
    let cancelled = false;
    let timerId: number | null = null;

    const tryReconnect = async () => {
      if (cancelled || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
      try {
        const ok = await ensureCloudUserInitialized(
          user.uid,
          accounts,
          tradesByAccount,
          activeAccountId,
          readLocalCustomChecklist()
        );
        if (!cancelled && ok) {
          setCloudReady(true);
        }
      } catch {
        // remain in local mode until next online event
      }
    };

    const onOnline = () => {
      void tryReconnect();
    };
    window.addEventListener('online', onOnline);
    timerId = window.setInterval(() => {
      void tryReconnect();
    }, 15000);

    return () => {
      cancelled = true;
      window.removeEventListener('online', onOnline);
      if (timerId !== null) window.clearInterval(timerId);
    };
  }, [user, cloudReady, accounts, tradesByAccount, activeAccountId]);

  // Subscribe to cloud profile and accounts when signed in
  useEffect(() => {
    if (!user || !cloudReady) return;
    const unsubProfile = subscribeUserProfile(user.uid, (prof) => {
      setCloudProfile(prof);
      if (prof?.activeAccountId) {
        setActiveAccountId(prof.activeAccountId);
      }
    });
    const unsubAccounts = subscribeUserAccounts(user.uid, (accs) => {
      setCloudAccounts(accs);
    });
    return () => {
      unsubProfile();
      unsubAccounts();
    };
  }, [user, cloudReady]);

  // Keep server-side chatOwners linked with authenticated user's saved Telegram Chat ID
  useEffect(() => {
    const cid = cloudProfile?.telegramChatId?.trim();
    if (!user || !cid) return;
    let cancelled = false;
    void (async () => {
      try {
        const token = await user.getIdToken();
        if (cancelled) return;
        await fetch('/api/telegram/link-chat', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ chatId: cid }),
        });
      } catch {
        // ignore transient error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, cloudProfile?.telegramChatId]);

  const effectiveAccounts = useMemo(
    () => (user && cloudAccounts.length > 0 ? cloudAccounts : accounts),
    [user, cloudAccounts, accounts]
  );

  const activeAccount = useMemo(
    () => effectiveAccounts.find((a) => a.id === activeAccountId) || effectiveAccounts[0],
    [effectiveAccounts, activeAccountId]
  );

  // Subscribe to trades for the active cloud account
  useEffect(() => {
    if (!user || !cloudReady || !activeAccount?.id) return;
    const unsubTrades = subscribeAccountTrades(user.uid, activeAccount.id, (list) => {
      setCloudTrades(list);
    });
    return () => unsubTrades();
  }, [user, cloudReady, activeAccount?.id]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(STORAGE_KEYS.THEME, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Sync lang & dir on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'fa' ? 'rtl' : 'ltr';
    document.title =
      lang === 'en'
        ? 'Crypto Trade Excel | Advanced Spot & Futures Journal'
        : 'اکسل ترید کریپتو | ژورنال هوشمند معاملات رمزارز';
    try {
      localStorage.setItem(STORAGE_KEYS.LANG, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.JALALI, String(useJalali));
    } catch {
      // ignore
    }
  }, [useJalali]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ACCOUNTS, JSON.stringify(accounts));
      localStorage.setItem(STORAGE_KEYS.ACTIVE_ACC, activeAccountId);
      localStorage.setItem(STORAGE_KEYS.TRADES_MAP, JSON.stringify(tradesByAccount));
    } catch {
      // ignore
    }
  }, [accounts, activeAccountId, tradesByAccount]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3800);
  };

  const rawTrades = useMemo(
    () => (user && cloudReady ? cloudTrades : tradesByAccount[activeAccount.id] || []),
    [user, cloudReady, cloudTrades, tradesByAccount, activeAccount.id]
  );

  const computedTrades = useMemo(
    () => computeLedger(rawTrades, activeAccount.initialCapital),
    [rawTrades, activeAccount.initialCapital]
  );

  const filteredTrades = useMemo(
    () => filterComputedTrades(computedTrades, filters),
    [computedTrades, filters]
  );

  const stats = useMemo(
    () => computeDashboardStats(computedTrades, activeAccount.initialCapital),
    [computedTrades, activeAccount.initialCapital]
  );

  const setLocalAccountTrades = (updater: (prev: Trade[]) => Trade[]) => {
    setTradesByAccount((prev) => ({
      ...prev,
      [activeAccount.id]: updater(prev[activeAccount.id] || []),
    }));
  };

  const handleSelectAccount = (nextAccId: string) => {
    setActiveAccountId(nextAccId);
    if (user && cloudReady) {
      void updateCloudProfileFields(user.uid, { activeAccountId: nextAccId });
    }
  };

  const sendTelegramTradeNotification = async (
    trade: Trade,
    checklistTotalCount: number
  ) => {
    if (
      !user ||
      !cloudProfile?.telegramNotificationsEnabled ||
      !cloudProfile?.notifyOnNewTrade ||
      !cloudProfile?.telegramChatId
    ) {
      return;
    }
    try {
      const token = await user.getIdToken();
      const rawCalc = calculateRawTradeValues(trade, activeAccount.initialCapital);
      await fetch('/api/telegram/notify', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          mode: 'trade',
          chatId: cloudProfile.telegramChatId,
          lang,
          accountName: formatAccountName(activeAccount.name, lang),
          checklistDone: (trade.checklist || []).length,
          checklistTotal: checklistTotalCount,
          checklistWarning: cloudProfile.notifyOnChecklistIncomplete,
          trade: {
            ...trade,
            netPnl: rawCalc.netPnl,
            realizedR: rawCalc.realizedR,
          },
        }),
      });
    } catch {
      // keep trade save resilient even if Telegram is unreachable
    }
  };

  const handleUpdateTrade = (id: string, patch: Partial<Trade>) => {
    if (user && cloudReady) {
      const existing = cloudTrades.find((tr) => tr.id === id);
      if (existing) {
        void saveCloudTrade(user.uid, activeAccount.id, { ...existing, ...patch }, false);
      }
      return;
    }
    setLocalAccountTrades((prev) => prev.map((tr) => (tr.id === id ? { ...tr, ...patch } : tr)));
  };

  const handleDeleteTrades = (ids: string[]) => {
    if (user && cloudReady) {
      void deleteCloudTrades(user.uid, activeAccount.id, ids);
      showNotice(t.notices.deleted(ids.length));
      return;
    }
    const idSet = new Set(ids);
    setLocalAccountTrades((prev) => prev.filter((tr) => !idSet.has(tr.id)));
    showNotice(t.notices.deleted(ids.length));
  };

  const handleDuplicateTrades = (ids: string[]) => {
    const idSet = new Set(ids);
    const clones = rawTrades
      .filter((tr) => idSet.has(tr.id))
      .map((tr, idx) => ({
        ...tr,
        id: `dup-${Date.now()}-${idx}`,
      }));

    if (user && cloudReady) {
      void saveCloudTradesBatch(user.uid, activeAccount.id, clones);
      showNotice(t.notices.duplicated(ids.length));
      return;
    }
    setLocalAccountTrades((prev) => [...prev, ...clones]);
    showNotice(t.notices.duplicated(ids.length));
  };

  const handleAddBlankRow = (): string => {
    const newId = `row-${Date.now()}`;
    const newTrade: Trade = {
      id: newId,
      date: new Date().toISOString().slice(0, 10),
      time: new Date().toTimeString().slice(0, 5),
      symbol: 'BTCUSDT',
      market: 'Futures',
      direction: 'LONG',
      entryPrice: 92000,
      exitPrice: 92000,
      stopLoss: 91000,
      takeProfit: 94500,
      volume: 0.1,
      leverage: 10,
      fee: 5,
      setup: SETUP_OPTIONS[0],
      timeframe: '1h',
      mistake: lang === 'en' ? 'No Mistake' : 'بدون خطا',
      notes: '',
      rating: 4,
      checklist: [],
    };
    if (user && cloudReady) {
      void saveCloudTrade(user.uid, activeAccount.id, newTrade, true);
      return newId;
    }
    setLocalAccountTrades((prev) => [...prev, newTrade]);
    return newId;
  };

  const handleSaveTradeModal = (
    trade: Trade,
    isEdit: boolean,
    checklistTotalCount = 5
  ) => {
    if (user && cloudReady) {
      void saveCloudTrade(user.uid, activeAccount.id, trade, !isEdit);
      if (!isEdit) {
        void sendTelegramTradeNotification(trade, checklistTotalCount);
      }
      showNotice(isEdit ? t.notices.updated(trade.symbol) : t.notices.added(trade.symbol));
      return;
    }
    if (isEdit) {
      setLocalAccountTrades((prev) => prev.map((tr) => (tr.id === trade.id ? trade : tr)));
      showNotice(t.notices.updated(trade.symbol));
    } else {
      setLocalAccountTrades((prev) => [...prev, trade]);
      showNotice(t.notices.added(trade.symbol));
    }
  };

  const handleSaveAccount = (account: TradingAccount, isNew: boolean) => {
    if (user && cloudReady) {
      void saveCloudAccount(user.uid, account, isNew).then(() => {
        if (isNew) {
          handleSelectAccount(account.id);
        }
      });
      showNotice(isNew ? t.notices.accCreated(account.name) : t.notices.accSaved(account.name));
      return;
    }
    if (isNew) {
      setAccounts((prev) => [...prev, account]);
      setTradesByAccount((prev) => ({ ...prev, [account.id]: [] }));
      setActiveAccountId(account.id);
      showNotice(t.notices.accCreated(account.name));
    } else {
      setAccounts((prev) => prev.map((a) => (a.id === account.id ? account : a)));
      showNotice(t.notices.accSaved(account.name));
    }
  };

  const handleDeleteAccount = (accId: string) => {
    if (effectiveAccounts.length <= 1) return;
    const remaining = effectiveAccounts.filter((a) => a.id !== accId);
    if (user && cloudReady) {
      void deleteCloudAccount(user.uid, accId);
      if (activeAccountId === accId) {
        handleSelectAccount(remaining[0].id);
      }
      showNotice(t.notices.accDeleted);
      return;
    }
    setAccounts(remaining);
    if (activeAccountId === accId) {
      setActiveAccountId(remaining[0].id);
    }
    showNotice(t.notices.accDeleted);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const imported = await parseImportedFile(file);
      if (imported.length === 0) {
        showNotice(t.notices.importEmpty);
      } else {
        if (user && cloudReady) {
          await saveCloudTradesBatch(user.uid, activeAccount.id, imported);
        } else {
          setLocalAccountTrades((prev) => [...prev, ...imported]);
        }
        showNotice(t.notices.importSuccess(imported.length));
      }
    } catch {
      showNotice(t.notices.importError);
    } finally {
      e.target.value = '';
    }
  };

  const handleOpenEditModal = (trade: ComputedTrade) => {
    setEditingTrade(trade);
    setTradeModalOpen(true);
  };

  const handleSelectLanguage = (nextLang: Lang) => {
    setLang(nextLang);
    setUseJalali(nextLang === 'fa');
  };

  const handleSignIn = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleSaveTelegramPrefs = async (patch: {
    telegramChatId: string;
    telegramNotificationsEnabled: boolean;
    notifyOnChecklistIncomplete: boolean;
  }) => {
    if (!user) return;
    if (!cloudReady) {
      const ok = await ensureCloudUserInitialized(
        user.uid,
        accounts,
        tradesByAccount,
        activeAccountId,
        readLocalCustomChecklist()
      );
      setCloudReady(ok);
      if (!ok) {
        throw new Error('Cloud database is currently unreachable. Please check your connection and try again.');
      }
    }
    await updateCloudProfileFields(user.uid, patch);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Bar: Empty center, 3-dots navigation menu on the side */}
      <header className="sticky top-0 z-30 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          {/* Zone 1: Single-line Brand Title */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('ledger');
            }}
            className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            {t.brand}
          </a>

          {/* Zone 2: Intentionally Empty Top Bar */}
          <div className="flex-1" />

          {/* Zone 3: Optional Log Trade CTA + 3-Dots Side Menu */}
          <div className="flex items-center gap-2 shrink-0">
            {activeTab !== 'security' &&
              activeTab !== 'appearance' &&
              activeTab !== 'tradingview' &&
              activeTab !== 'demo' &&
              activeTab !== 'community' && (
              <button
                type="button"
                onClick={() => {
                  setEditingTrade(null);
                  setPrefillTrade(null);
                  setTradeModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{t.ctaNewTrade}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => handleSelectLanguage(lang === 'en' ? 'fa' : 'en')}
              title={lang === 'en' ? 'Switch UI to Persian' : 'تغییر زبان سایت به انگلیسی'}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Languages className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>{lang === 'en' ? 'FA' : 'EN'}</span>
            </button>

            <div className="relative" ref={navMenuRef}>
              <button
                type="button"
                aria-label="Sections Menu"
                aria-expanded={navMenuOpen}
                onClick={() => setNavMenuOpen((v) => !v)}
                className="p-2 text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-md transition-colors"
              >
                <MoreVertical className="w-4 h-4" />
              </button>

              {navMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setNavMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <nav className="absolute end-0 mt-2 w-60 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-xl py-1.5 z-50">
                    {(
                      [
                        { id: 'ledger', label: t.nav.ledger, Icon: FileSpreadsheet },
                        { id: 'analytics', label: t.nav.analytics, Icon: BarChart3 },
                        { id: 'calendar', label: t.nav.calendar, Icon: Calendar },
                        { id: 'risk', label: t.nav.risk, Icon: Calculator },
                        { id: 'tradingview', label: t.nav.tradingview, Icon: CandlestickChart },
                        { id: 'demo', label: t.nav.demo, Icon: Wallet },
                        { id: 'community', label: t.nav.community, Icon: Newspaper },
                        { id: 'appearance', label: t.nav.appearance, Icon: Palette },
                        { id: 'security', label: t.nav.security, Icon: ShieldCheck },
                      ] as const
                    ).map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setActiveTab(id);
                          setNavMenuOpen(false);
                        }}
                        className={`w-full px-3.5 py-2.5 text-xs flex items-center gap-2.5 text-start transition-colors ${
                          activeTab === id
                            ? 'bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-semibold'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </nav>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Workspace Toolbar (Ledger Only) */}
      {activeTab === 'ledger' && (
        <div className="bg-white/80 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Account Switcher & Settings */}
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="account-select" className="text-xs text-slate-500 dark:text-slate-400">
              {t.toolbar.accountLabel}
            </label>
            <select
              id="account-select"
              value={activeAccount.id}
              onChange={(e) => handleSelectAccount(e.target.value)}
              className="px-3 py-1.5 text-xs font-semibold bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md text-slate-800 dark:text-slate-100 focus:outline-none focus:border-sky-500"
            >
              {effectiveAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {formatAccountName(acc.name, lang)} (${acc.initialCapital.toLocaleString('en-US')})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>{t.toolbar.accountSettings}</span>
            </button>
          </div>

          {/* Excel Export/Import & Preferences */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleImportFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t.toolbar.importExcel}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                exportWorkbookToXLSX(activeAccount, computedTrades, stats);
                showNotice(t.notices.xlsxExported);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-md hover:bg-emerald-100 dark:hover:bg-emerald-950 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{t.toolbar.exportExcel}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                exportTradesToCSV(computedTrades, activeAccount.name);
                showNotice(t.notices.csvExported);
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.toolbar.csv}</span>
            </button>

            <button
              type="button"
              onClick={downloadExcelTemplate}
              className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0"
            >
              <span>{t.toolbar.template}</span>
            </button>
          </div>
        </div>
        </div>
      )}

      {/* Main Content Container */}
      <main
        className={`flex-1 w-full mx-auto ${
          activeTab === 'tradingview' || activeTab === 'demo'
            ? 'max-w-none px-2 sm:px-4 py-3 space-y-3'
            : 'max-w-[1440px] px-4 sm:px-6 py-5 space-y-5'
        }`}
      >

        {/* Toast Feedback Banner */}
        {notice && (
          <div className="px-4 py-2.5 text-xs font-medium bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200 rounded-md flex items-center justify-between">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="text-sky-600 dark:text-sky-400 hover:underline ms-4"
            >
              {t.notices.close}
            </button>
          </div>
        )}

        {/* Active Sheet Content */}
        {activeTab === 'ledger' && (
          <>
            {/* Executive KPI Summary Strip (Ledger Only) */}
            <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg divide-y md:divide-y-0 md:divide-x rtl:md:divide-x-reverse divide-slate-200 dark:divide-slate-800">
              <div className="p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.kpi.currentEquity}</div>
                <div dir="ltr" className="font-mono-num text-lg font-bold text-slate-900 dark:text-white mt-1 text-start">
                  {formatCurrency(stats.currentEquity)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {t.kpi.totalReturn}:{' '}
                  <span
                    dir="ltr"
                    className={`font-mono-num font-semibold ${
                      stats.totalReturnPercent >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {stats.totalReturnPercent > 0 ? `+${stats.totalReturnPercent}%` : `${stats.totalReturnPercent}%`}
                  </span>
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.kpi.netPnl}</div>
                <div
                  dir="ltr"
                  className={`font-mono-num text-lg font-bold mt-1 text-start ${
                    stats.netPnl >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {formatCurrency(stats.netPnl, true)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {t.kpi.totalFees}: <span className="font-mono-num" dir="ltr">${stats.totalFees.toFixed(2)}</span>
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.kpi.winRate}</div>
                <div dir="ltr" className="font-mono-num text-lg font-bold text-slate-900 dark:text-white mt-1 text-start">
                  {stats.winRate}%
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {t.kpi.winLossBe(stats.winCount, stats.lossCount, stats.beCount)}
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.kpi.profitFactor}</div>
                <div dir="ltr" className="font-mono-num text-lg font-bold text-slate-900 dark:text-white mt-1 text-start">
                  {stats.profitFactor}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {t.kpi.avgWinLoss(stats.avgWin.toFixed(0), stats.avgLoss.toFixed(0))}
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.kpi.expectancy}</div>
                <div
                  dir="ltr"
                  className={`font-mono-num text-lg font-bold mt-1 text-start ${
                    stats.expectancyDollar >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {formatCurrency(stats.expectancyDollar, true)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {t.kpi.avgRealizedR}:{' '}
                  <span className="font-mono-num font-semibold" dir="ltr">
                    {stats.avgRealizedR > 0 ? `+${stats.avgRealizedR}R` : `${stats.avgRealizedR}R`}
                  </span>
                </div>
              </div>

              <div className="p-4">
                <div className="text-xs text-slate-500 dark:text-slate-400">{t.kpi.maxDrawdown}</div>
                <div dir="ltr" className="font-mono-num text-lg font-bold text-rose-700 dark:text-rose-400 mt-1 text-start">
                  -{stats.maxDrawdownPercent}%
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {t.kpi.ddAmountStreak(formatCurrency(stats.maxDrawdownDollar), stats.maxWinStreak)}
                </div>
              </div>
            </section>

            <TradeSpreadsheet
              trades={filteredTrades}
              allTradesCount={computedTrades.length}
              initialCapital={activeAccount.initialCapital}
              filters={filters}
              onFiltersChange={setFilters}
              onUpdateTrade={handleUpdateTrade}
              onDeleteTrades={handleDeleteTrades}
              onDuplicateTrades={handleDuplicateTrades}
              onAddBlankRow={handleAddBlankRow}
              onOpenEditModal={handleOpenEditModal}
              useJalali={useJalali}
              lang={lang}
            />
          </>
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView trades={computedTrades} stats={stats} useJalali={useJalali} lang={lang} />
        )}

        {activeTab === 'calendar' && (
          <CalendarView
            trades={computedTrades}
            useJalali={useJalali}
            onOpenEditModal={handleOpenEditModal}
            lang={lang}
          />
        )}

        {activeTab === 'risk' && <RiskCalculatorView lang={lang} />}

        {activeTab === 'tradingview' && (
          <TradingViewSection
            darkMode={darkMode}
            lang={lang}
            user={user}
            telegramChatId={cloudProfile?.telegramChatId || ''}
            requestedSymbol={chartSymbolRequest}
            onSignIn={handleSignIn}
            onSaveTelegramChatId={async (chatId) => {
              if (!user) return;
              await updateCloudProfileFields(user.uid, { telegramChatId: chatId });
              const token = await user.getIdToken();
              await fetch('/api/telegram/link-chat', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({ chatId }),
              });
            }}
            onLogPositionToExcel={(pos, livePrice) => {
              const exit =
                pos.status === 'tp_hit'
                  ? pos.takeProfit
                  : pos.status === 'sl_hit'
                  ? pos.stopLoss
                  : pos.closedPrice || livePrice || pos.takeProfit;
              setEditingTrade(null);
              setPrefillTrade({
                symbol: pos.symbol,
                market: 'Futures',
                direction: pos.direction,
                entryPrice: pos.entryPrice,
                exitPrice: exit,
                stopLoss: pos.stopLoss,
                takeProfit: pos.takeProfit,
                notes: `Chart Position #${pos.id} (${pos.source})`,
              });
              setTradeModalOpen(true);
            }}
          />
        )}

        {activeTab === 'demo' && (
          <DemoExchangeView
            darkMode={darkMode}
            lang={lang}
            user={user}
            telegramChatId={cloudProfile?.telegramChatId || ''}
            onSignIn={handleSignIn}
            onSaveTelegramChatId={async (chatId) => {
              if (!user) return;
              await updateCloudProfileFields(user.uid, { telegramChatId: chatId });
              const token = await user.getIdToken();
              await fetch('/api/telegram/link-chat', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${token}`,
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({ chatId, lang }),
              });
            }}
          />
        )}

        {activeTab === 'community' && (
          <CommunityView
            user={user}
            lang={lang}
            onSignIn={handleSignIn}
            initialPostId={initialCommunityPostId}
            onOpenSymbolChart={(symbol) => {
              setChartSymbolRequest({ symbol, nonce: Date.now() });
              setActiveTab('tradingview');
            }}
          />
        )}

        {activeTab === 'appearance' && (
          <AppearanceView
            lang={lang}
            darkMode={darkMode}
            onSelectLanguage={handleSelectLanguage}
            onSelectDarkMode={setDarkMode}
            user={user}
            telegramChatId={cloudProfile?.telegramChatId || ''}
          />
        )}

        {activeTab === 'security' && (
          <SecuritySyncView
            user={user}
            profile={cloudProfile}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onSaveTelegramPrefs={handleSaveTelegramPrefs}
            lang={lang}
          />
        )}
      </main>

      {/* Modals */}
      <TradeModal
        isOpen={tradeModalOpen}
        editingTrade={editingTrade}
        prefillTrade={prefillTrade}
        currentEquity={stats.currentEquity}
        onClose={() => {
          setTradeModalOpen(false);
          setEditingTrade(null);
          setPrefillTrade(null);
        }}
        onSave={handleSaveTradeModal}
        lang={lang}
        customChecklistRules={user ? cloudProfile?.customChecklist : undefined}
        onCustomChecklistChange={
          user && cloudReady
            ? (rules) => {
                void updateCloudProfileFields(user.uid, { customChecklist: rules });
              }
            : undefined
        }
      />

      <AccountModal
        isOpen={accountModalOpen}
        accounts={effectiveAccounts}
        activeAccount={activeAccount}
        onClose={() => setAccountModalOpen(false)}
        onSaveAccount={handleSaveAccount}
        onDeleteAccount={handleDeleteAccount}
        lang={lang}
      />
    </div>
  );
}
